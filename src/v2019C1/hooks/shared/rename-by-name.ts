import {
	changedAfterRename,
	createdAfterRename,
	recordsInTransaction,
	renameIndexOf,
	renameWindow,
	stateAtRename,
} from './name-holders-in-transaction'
import { updatedOperation } from './record-ops'
import { readByValue, readVerdict } from './rename-by-name-ambiguity'
import { BY_NAME_REFERRERS, IED_NAMING, RENAMED_TAGS } from './rename-by-name.constants'
import { tupleWriteOperation } from './tuple-names-operation'

import { toRawRecord } from '@dialecte/core/helpers'

import { IED_TAG } from '@/v2019C1/constants/element-tags.constants'
import { RELATIVE_IED_NAME } from '@/v2019C1/constants/naming'
import { classifyIed } from '@/v2019C1/extensions/lifecycle/ied/classify-ieds'
import { iedNameOf } from '@/v2019C1/extensions/reference/query/ied-tuple/ied-name-of'
import { tuplePairApplies } from '@/v2019C1/extensions/reference/query/ied-tuple/tuple-pair-applies'
import { readAttribute } from '@/v2019C1/helpers'

import type {
	AddressChain,
	ByNameReferrer,
	ByNameReferrerRecord,
	NotFollowedReferrerTag,
	NamedRecord,
	NamingKind,
	NotFollowedReference,
	RenameByName,
	RenameByNameParams,
	RenameByNameRead,
	RenamedChain,
	RenameVerdict,
	ReferrerRecords,
	Wanted,
} from './rename-by-name.types'
import type { Scl, Config } from '@/v2019C1/config'
import type { TupleReferenceWrite } from '@/v2019C1/extensions/reference/query/ied-tuple/ied-tuple.types'
import type * as Core from '@dialecte/core'
import type { AnyRawRecord } from '@dialecte/core'

// dialecte-allow duplicate-read: the tuple rename calls this for the references named by names, then follows by uuid
/**
 * When an element naming a part of a tuple address is renamed (an IED, an access point, a control block, a logical
 * device), the references naming it by names alone take the new name: a reference with no uuid of its own for the part,
 * naming the rest of the renamed element's chain (its IED; its logical device or control block for an address). The
 * referrers are the registry's (`BY_NAME_REFERRERS`): for an IED, every tuple reference naming it by an attribute or
 * its text, and the specified naming of a specification IED's LNodes (written in place); for an access point, the
 * `ConnectedAP`, `KDC`, `ServerAt` and `IEDName` naming it, and the `ClientLN`, `Association` and `ExtCtrl` reaching
 * their target through it (`apRef`); for a control block or a logical device, the `GSE` and `SMV` addressing it.
 *
 * Nothing follows while the names cannot tell the element from another (`readVerdict`): the reference stays as it is and
 * the commit's preview lists it ({@link listRenameNotFollowed}). A reference placed by its position (a `ServerAt`, an
 * `iedName="@"`) names no IED, so another IED holding its IED's name leaves it decidable.
 */
export async function followRenameByName(
	query: Core.Query<Config>,
	params: RenameByNameParams,
): Promise<Scl.Operation[]> {
	const read = await readRenameByName(query, { ...params, wanted: 'followed' })
	if (!read) return []
	const { rename } = read
	return read.referrers.flatMap(function followed({ referrer, record, reason }): Scl.Operation[] {
		if (reason) return []
		const write = byNameWrite({
			referrer,
			record,
			oldValue: rename.oldValue,
			newValue: rename.newValue,
		})
		if (!write) return []
		return [
			referrer.write === 'in-place'
				? inPlaceOperation({ record, write })
				: tupleWriteOperation({ record, write }),
		]
	})
}

// dialecte-allow duplicate-read: the preview calls this per renamed record; it lists one rename's references
/**
 * The references a rename left on the former name because its names could not tell the element from another, each with
 * the reason (see {@link followRenameByName}), in the registry order of the referrer tags (an IED's specified namings
 * first), then in document order. Read on the staged state by the commit's preview (`replay`): judged as the rename's
 * hook judged it, a reference the transaction wrote after the rename none it left. Limit: only the record's first update
 * changing its name is replayed; a later rename of the same record in the transaction is not listed.
 */
export async function listRenameNotFollowed(
	query: Core.Query<Config>,
	params: RenameByNameParams,
): Promise<NotFollowedReference[]> {
	const read = await readRenameByName(query, { ...params, wanted: 'left' })
	if (!read) return []
	const { rename } = read
	return read.referrers.flatMap(function listed({
		referrer,
		record,
		reason,
	}): NotFollowedReference[] {
		if (!reason) return []
		return [
			{
				element: { tagName: referrer.tagName, id: record.id },
				attribute: 'text' in referrer.carrier ? 'value' : referrer.carrier.attribute,
				value: rename.oldValue,
				reason,
			},
		]
	})
}

/**
 * What a referrer writes to name `newValue`; `undefined` unless it names `oldValue` by names alone: no uuid on a pair
 * carrying the part that applies to it, its carrier holding the old value (for the IED kind, its IED attribute or text;
 * `@` names no IED by its name). The other parts of the chain are the reader's to check.
 */
export function byNameWrite(params: {
	referrer: ByNameReferrer
	record: AnyRawRecord
	oldValue: string
	newValue: string
}): TupleReferenceWrite | undefined {
	const { referrer, record, oldValue, newValue } = params
	if (!isNamesOnly({ referrer, record }) || carriedValue({ referrer, record }) !== oldValue) {
		return undefined
	}
	return 'text' in referrer.carrier
		? { attributes: {}, value: newValue }
		: { attributes: { [referrer.carrier.attribute]: newValue }, value: undefined }
}

/** The referrer of a kind a tag is, if it is one. */
export function byNameReferrerOf(params: {
	kind: NamingKind
	tagName: string
}): ByNameReferrer | undefined {
	const { kind, tagName } = params
	return BY_NAME_REFERRERS.get(kind)?.find((referrer) => referrer.tagName === tagName)
}

/**
 * The rename an update is and the records naming the renamed element by names alone, each with the reason it is left.
 * Read per kind in an order that reads no more than the answer needs: an IED or an access point is judged first (the
 * verdict needs no referrer), a control block or a logical device after its addresses are found (most renames have none).
 */
async function readRenameByName(
	query: Core.Query<Config>,
	params: RenameByNameParams & { wanted: Wanted },
): Promise<RenameByNameRead | undefined> {
	const rename = readRename(params)
	if (!rename) return undefined
	const read =
		rename.kind.kind === 'ied'
			? await readIedRename(query, { ...params, rename })
			: rename.kind.context.every((part) => part === 'ied')
				? await readAccessPointRename(query, { ...params, rename })
				: await readAddressRename(query, { ...params, rename })
	return read && { rename, referrers: read }
}

/**
 * The rename an update is: a renamed tag a referrer follows, its identity attribute changed. Replayed, the rename is the
 * record's first update changing that attribute (`at`); a record whose last value is the one before it is none.
 */
function readRename(params: RenameByNameParams): RenameByName | undefined {
	const { oldRecord, newRecord, transaction, replay } = params
	const renamedTag = RENAMED_TAGS.get(newRecord.tagName)
	if (!renamedTag) return undefined
	const { attribute } = renamedTag
	const last = {
		oldValue: valueOf({ record: oldRecord, attribute }),
		newValue: valueOf({ record: newRecord, attribute }),
	}
	if (!last.oldValue || !last.newValue || last.oldValue === last.newValue) return undefined
	if (!replay) {
		return {
			...renamedTag,
			renamed: newRecord,
			oldValue: last.oldValue,
			newValue: last.newValue,
			at: undefined,
		}
	}
	const at = renameIndexOf({ operations: transaction, renamedId: newRecord.id, attribute })
	const first = at === undefined ? undefined : transaction[at]
	if (first?.status !== 'updated') return undefined
	const oldValue = valueOf({ record: first.oldRecord, attribute })
	const newValue = valueOf({ record: first.newRecord, attribute })
	if (!oldValue || !newValue || oldValue === last.newValue) return undefined
	return { ...renamedTag, renamed: newRecord, oldValue, newValue, at }
}

/**
 * An IED's rename: the IEDs holding the old or the new name first (one lookup), judged; then, for a specification IED,
 * its specified namings; then the referrers in registry order, at once. The referrers naming it by their own IED
 * attribute or text, nothing else to read.
 */
async function readIedRename(
	query: Core.Query<Config>,
	params: RenameByNameParams & { rename: RenameByName; wanted: Wanted },
): Promise<ByNameReferrerRecord[] | undefined> {
	const { rename, transaction, wanted } = params
	const holders = await readByValue(query, {
		tagName: rename.renamed.tagName,
		attribute: rename.attribute,
		values: [rename.oldValue, rename.newValue],
	})
	const verdict = await readVerdict(query, { rename, chain: { holders }, transaction })
	if (!isWorthReading({ verdict, wanted })) return undefined

	// the specified naming names a specification IED only: the IED's kind is read once a verdict leaves something to read
	const gated = rename.referrers.filter((referrer) => referrer.onlyFor === 'specification-ied')
	const found: ReferrerRecords[] = []
	if (gated.length > 0) {
		const kind = await classifyIed(query, { ied: { tagName: IED_TAG, id: rename.renamed.id } })
		const specified = kind === 'specification' ? gated : []
		const lookups = await Promise.all(
			specified.map(function lookUp(referrer) {
				return readCarrying(query, { referrer, value: rename.oldValue })
			}),
		)
		found.push(...specified.map((referrer, at) => ({ referrer, records: lookups[at] ?? [] })))
	}
	const others = rename.referrers.filter((referrer) => referrer.onlyFor === undefined)
	const lookups = await Promise.all(
		others.map(function lookUp(referrer) {
			return readCarrying(query, { referrer, value: rename.oldValue })
		}),
	)
	found.push(...others.map((referrer, at) => ({ referrer, records: lookups[at] ?? [] })))
	const named = keepNamesOnly({ found, rename, transaction }).filter(
		({ referrer, record }) => carriedValue({ referrer, record }) === rename.oldValue,
	)
	return withReasons({ named, verdict })
}

// dialecte-allow duplicate-read: the received sections read the names reaching an access point, this the references naming it
/**
 * An access point's rename: its IED, then at once the IEDs holding the IED's name, the IED's access points (the scope,
 * and the `ServerAt` they hold) and the referrers that may name their IED by their position (`ExtCtrl`), judged; then
 * the other referrers and the `ServerAt` records at once; a referrer naming its IED `@` climbed to its IED.
 */
async function readAccessPointRename(
	query: Core.Query<Config>,
	params: RenameByNameParams & { rename: RenameByName; wanted: Wanted },
): Promise<ByNameReferrerRecord[] | undefined> {
	const { rename, transaction, wanted } = params
	const [step] = rename.scope.selector
	if (!rename.renamed.parent) return undefined
	const ied = await query.getRecord(rename.renamed.parent)
	const iedName = ied && nameAtRename({ record: ied, rename, transaction })
	if (!ied || !iedName) return undefined
	const positional = rename.referrers.filter((referrer) => 'ancestor' in referrer.iedRole)
	const relative = rename.referrers.filter(
		(referrer) => referrer.relative && !positional.includes(referrer),
	)
	const [iedsNamed, holders, ...relativeRecords] = await Promise.all([
		readByValue(query, { tagName: IED_TAG, attribute: IED_NAMING.attribute, values: [iedName] }),
		query.any.getRecords(ied.children.filter((child) => child.tagName === step)),
		...relative.map(function lookUp(referrer) {
			return readCarrying(query, { referrer, value: rename.oldValue })
		}),
	])
	const scope = holders.flatMap((holder) => (holder ? [holder] : []))
	const chain: RenamedChain = { ied, iedName, holder: ied, iedsNamed, holders: scope }
	const verdict = await readVerdict(query, { rename, chain, transaction })
	if (!isWorthReading({ verdict, wanted })) return undefined
	const positionalRefs: Scl.Ref<NotFollowedReferrerTag>[] = scope.flatMap((holder) =>
		positional.flatMap((referrer) =>
			holder.children.flatMap((child) =>
				child.tagName === referrer.tagName ? [{ tagName: referrer.tagName, id: child.id }] : [],
			),
		),
	)
	const holdsRelative = relative.some((referrer, at) =>
		(relativeRecords[at] ?? []).some((record) => holdsRelativeIedName({ referrer, record })),
	)
	if (wanted === 'followed' && verdict.iedLink && positionalRefs.length === 0 && !holdsRelative) {
		return undefined
	}

	// in the hook, a shared IED name leaves every referrer naming the IED: only those placed by position are read
	const lookUpByName = !(wanted === 'followed' && verdict.iedLink)
	const found = await readAccessPointReferrers(query, {
		rename,
		positional: { referrers: positional, refs: positionalRefs },
		relative: { referrers: relative, records: relativeRecords },
		lookUpByName,
	})
	const candidates = keepNamesOnly({ found, rename, transaction }).filter(
		({ referrer, record }) => carriedValue({ referrer, record }) === rename.oldValue,
	)
	const named = await keepNamingTheIed(query, { candidates, ied, iedName })
	return withReasons({ named, verdict })
}

// dialecte-allow duplicate-read: the received sections read the names reaching an access point, this the references naming it
/**
 * The records of each referrer of an access point's rename, in registry order: the relative ones already looked up, the
 * `ServerAt` placed by position read by ref, the others looked up by the old name (unless `lookUpByName` is off), at once.
 */
async function readAccessPointReferrers(
	query: Core.Query<Config>,
	params: {
		rename: RenameByName
		positional: { referrers: readonly ByNameReferrer[]; refs: Scl.Ref<NotFollowedReferrerTag>[] }
		relative: {
			referrers: readonly ByNameReferrer[]
			records: readonly (readonly Scl.RawRecord<Scl.ElementsOf>[])[]
		}
		lookUpByName: boolean
	},
): Promise<ReferrerRecords[]> {
	const { rename, positional, relative, lookUpByName } = params
	const looked = lookUpByName
		? rename.referrers.filter(
				(referrer) =>
					!positional.referrers.includes(referrer) && !relative.referrers.includes(referrer),
			)
		: []
	const [positionalRecords, ...namedRecords] = await Promise.all([
		positional.refs.length > 0 ? query.getRecords(positional.refs) : Promise.resolve([]),
		...looked.map(function lookUp(referrer) {
			return readCarrying(query, { referrer, value: rename.oldValue })
		}),
	])
	return rename.referrers.map(function recordsOf(referrer): ReferrerRecords {
		if (relative.referrers.includes(referrer)) {
			return { referrer, records: relative.records[relative.referrers.indexOf(referrer)] ?? [] }
		}
		if (positional.referrers.includes(referrer)) {
			return {
				referrer,
				records: positionalRecords.flatMap((record) =>
					record?.tagName === referrer.tagName ? [toRawRecord(record)] : [],
				),
			}
		}
		const at = looked.indexOf(referrer)
		return { referrer, records: at < 0 ? [] : (namedRecords[at] ?? []) }
	})
}

/**
 * A control block's or a logical device's rename: the addresses naming the old value by names alone first (most renames
 * have none, and stop there); then the chain (ancestors up to the IED, the LN0 and its control blocks), the addresses'
 * parents (their IED) and, last, the verdict.
 */
async function readAddressRename(
	query: Core.Query<Config>,
	params: RenameByNameParams & { rename: RenameByName; wanted: Wanted },
): Promise<ByNameReferrerRecord[] | undefined> {
	const { rename, transaction } = params
	const lookups = await Promise.all(
		rename.referrers.map(function lookUp(referrer) {
			return readCarrying(query, { referrer, value: rename.oldValue })
		}),
	)
	const found = rename.referrers.map((referrer, at) => ({ referrer, records: lookups[at] ?? [] }))
	const candidates = keepNamesOnly({ found, rename, transaction })
	if (candidates.length === 0) return undefined

	const chain = await readAddressChain(query, { rename, transaction })
	const { iedName } = chain
	if (!iedName) return undefined
	const { after } = renameWindow({ operations: transaction, at: rename.at })
	const parents = await query.any.getRecords(
		candidates.flatMap(({ record }) => (record.parent ? [record.parent] : [])),
	)
	const parentsById = new Map(
		parents.flatMap((parent): [string, AnyRawRecord][] => (parent ? [[parent.id, parent]] : [])),
	)
	const named = candidates.filter(function namesTheChain({ referrer, record }) {
		const parent = record.parent ? parentsById.get(record.parent.id) : undefined
		if (!parent) return false
		// the IED a parent named at the rename, as the chain's own name is read at the rename
		const ancestry = [stateAtRename({ after, record: parent })]
		if (iedNameOf({ role: referrer.iedRole, record, ancestry }) !== iedName) return false
		return namesTheContext({ referrer, record, chain })
	})
	if (named.length === 0) return undefined
	const verdict = await readVerdict(query, {
		rename,
		chain: { ied: chain.ied, iedName, holder: chain.holder, holders: chain.holders },
		transaction,
	})
	return withReasons({ named, verdict })
}

/** The chain of a renamed control block or logical device: its IED, its logical device, its LN0 and control blocks. */
async function readAddressChain(
	query: Core.Query<Config>,
	params: { rename: RenameByName; transaction: readonly Scl.Operation[] },
): Promise<AddressChain> {
	const { rename, transaction } = params
	const { renamed, scope } = rename
	const ancestors = await readAncestors(query, { renamed })
	const chain: AnyRawRecord[] = [renamed, ...ancestors]
	const logged = recordsInTransaction({ operations: transaction })
	const ied = ancestors.find((ancestor) => ancestor.tagName === IED_TAG)
	const iedName = ied && nameAtRename({ record: ied, rename, transaction })
	const deviceTags = tagsOfKind({ kind: 'logicalDevice' })
	const logicalDevice = chain.find((record) => deviceTags.has(record.tagName))
	const blockTags = controlBlockTagsOf({ rename })
	// the element holding the control blocks (their key's holder: the LN0), up the chain or below the logical device
	const blockHolderTags = new Set<string>(
		[...blockTags].flatMap((tagName) => RENAMED_TAGS.get(tagName)?.scope.holder ?? []),
	)
	const blockHolder =
		chain.find((record) => blockHolderTags.has(record.tagName)) ??
		(await readChildOf(query, { parent: logicalDevice, tags: blockHolderTags, logged }))
	const blocks = await query.any.getRecords(
		(blockHolder?.children ?? []).filter((child) => blockTags.has(child.tagName)),
	)
	const controlBlocks = blocks.flatMap((block) => (block ? [block] : []))
	const holder =
		chain.find((record) => record.tagName === scope.holder) ??
		(blockHolder?.tagName === scope.holder ? blockHolder : undefined)
	const [step] = scope.selector
	const holders =
		scope.selector.length === 1 && holder !== undefined && holder.id === blockHolder?.id
			? controlBlocks.filter((block) => block.tagName === step)
			: undefined
	const { after } = renameWindow({ operations: transaction, at: rename.at })
	return {
		ied,
		iedName,
		holder,
		holders,
		logicalDevice: logicalDevice && stateAtRename({ after, record: logicalDevice }),
		controlBlocks: controlBlocksAtRename({ controlBlocks, blockHolder, blockTags, after }),
	}
}

/**
 * The control blocks of the holder as they stood at the rename: those there now but created after it, and those the
 * transaction deleted after it, each in its state then (no read: the deleted ones are the log's).
 */
function controlBlocksAtRename(params: {
	controlBlocks: readonly AnyRawRecord[]
	blockHolder: AnyRawRecord | undefined
	blockTags: ReadonlySet<string>
	after: readonly Scl.Operation[]
}): AnyRawRecord[] {
	const { controlBlocks, blockHolder, blockTags, after } = params
	const created = createdAfterRename({ after })
	const deleted = after.flatMap((operation) =>
		operation.status === 'deleted' &&
		operation.oldRecord.parent?.id === blockHolder?.id &&
		blockTags.has(operation.oldRecord.tagName) &&
		!created.has(operation.oldRecord.id)
			? [operation.oldRecord]
			: [],
	)
	return [...controlBlocks.filter((block) => !created.has(block.id)), ...deleted].map((block) =>
		stateAtRename({ after, record: block }),
	)
}

/**
 * The ancestors of the renamed element up to its IED, as they stand now (a limit: an element moved to another IED after
 * its rename is judged in its new place). A renamed element the transaction deleted afterwards is climbed from its
 * parent, which the store still holds.
 */
async function readAncestors(
	query: Core.Query<Config>,
	params: { renamed: Scl.RawRecord<Scl.ElementsOf> },
): Promise<AnyRawRecord[]> {
	const { renamed } = params
	const ancestors: AnyRawRecord[] = await query.findAncestors(renamed, { stopAtTagName: IED_TAG })
	if (ancestors.length > 0) return ancestors
	const [fromParent] = await query.any.findAncestorsOfEach([renamed])
	const upToIed = fromParent ?? []
	const iedAt = upToIed.findIndex((ancestor) => ancestor.tagName === IED_TAG)
	return iedAt < 0 ? upToIed : upToIed.slice(0, iedAt + 1)
}

/** The child of `parent` of one of the tags, read; from the log when the transaction deleted it; none when it holds none. */
async function readChildOf(
	query: Core.Query<Config>,
	params: {
		parent: AnyRawRecord | undefined
		tags: ReadonlySet<string>
		logged: ReadonlyMap<string, AnyRawRecord>
	},
): Promise<AnyRawRecord | undefined> {
	const { parent, tags, logged } = params
	const ref = parent?.children.find((child) => tags.has(child.tagName))
	if (!ref) return undefined
	return (await query.any.getRecord(ref)) ?? logged.get(ref.id)
}

// dialecte-allow duplicate-read: no read here, the control block tags are derived from the registry's pairs
/**
 * The control blocks an address's context reads: the renamed one's tag for a control block rename, the tags the
 * addresses name (`GSEControl`, `SampledValueControl`) for a logical device rename.
 */
function controlBlockTagsOf(params: { rename: RenameByName }): Set<string> {
	const { rename } = params
	const named = rename.referrers.flatMap((referrer) =>
		referrer.contextAttributes.controlBlock === undefined
			? []
			: referrer.uuidPairs.flatMap((pair) => pair.target),
	)
	return new Set(named.length > 0 ? named : [rename.renamed.tagName])
}

/**
 * Whether an address names the rest of the renamed element's chain: the `inst` of its logical device (a control block
 * rename), or the name of a control block of its kind in the LN0 (a logical device rename), as the chain stood at the
 * rename.
 */
function namesTheContext(params: {
	referrer: ByNameReferrer
	record: AnyRawRecord
	chain: AddressChain
}): boolean {
	const { referrer, record, chain } = params
	const { lDevice, controlBlock } = referrer.contextAttributes
	if (lDevice !== undefined) {
		const inst = valueOf({ record, attribute: lDevice })
		const { logicalDevice } = chain
		if (inst === undefined || !logicalDevice) return false
		if (identityOf({ record: logicalDevice }) !== inst) return false
	}
	if (controlBlock !== undefined) {
		const name = valueOf({ record, attribute: controlBlock })
		const targets = referrer.uuidPairs.flatMap((pair) => pair.target)
		return (
			name !== undefined &&
			chain.controlBlocks.some(
				(block) => targets.includes(block.tagName) && identityOf({ record: block }) === name,
			)
		)
	}
	return true
}

/** The value of a renamed tag's identity a record holds. */
function identityOf(params: { record: AnyRawRecord }): string | undefined {
	const { record } = params
	const attribute = RENAMED_TAGS.get(record.tagName)?.attribute
	return attribute === undefined ? undefined : valueOf({ record, attribute })
}

/**
 * The records naming the access point's IED: by its name, by `@` from inside it (climbed to its IED, one read for all),
 * or by sitting in it (a `ServerAt`, read from its access points).
 */
async function keepNamingTheIed(
	query: Core.Query<Config>,
	params: { candidates: readonly NamedRecord[]; ied: AnyRawRecord; iedName: string },
): Promise<NamedRecord[]> {
	const { candidates, ied, iedName } = params
	const relative = candidates.filter((candidate) => holdsRelativeIedName(candidate))
	const ancestries =
		relative.length > 0
			? await query.any.findAncestorsOfEach(relative.map(({ record }) => record))
			: []
	const inIed = new Set(
		relative.flatMap(({ record }, at) =>
			ancestries[at]?.some((ancestor) => ancestor.id === ied.id) ? [record.id] : [],
		),
	)
	return candidates.filter(function namesTheIed({ referrer, record }) {
		if ('ancestor' in referrer.iedRole || inIed.has(record.id)) return true
		return iedNameOf({ role: referrer.iedRole, record, ancestry: [] }) === iedName
	})
}

/**
 * The records of each referrer that name the old value by names alone, in referrer order. Replayed, each is judged as
 * it was at the rename (its state then, the one its hook saw), but those the transaction wrote after the rename
 * ({@link writtenAfterRename}).
 */
function keepNamesOnly(params: {
	found: readonly ReferrerRecords[]
	rename: RenameByName
	transaction: readonly Scl.Operation[]
}): NamedRecord[] {
	const { found, rename, transaction } = params
	const { after } = renameWindow({ operations: transaction, at: rename.at })
	const written = writtenAfterRename({ rename, after })
	return found.flatMap(({ referrer, records }) =>
		records.flatMap((current) => {
			if (written.has(current.id)) return []
			const record = stateAtRename({ after, record: current })
			return isNamesOnly({ referrer, record }) ? [{ referrer, record }] : []
		}),
	)
}

/**
 * The ids of the referrers the transaction wrote after the rename: created after it, or changed after it in their
 * carrier (an attribute, or the text). The rename left none of them: what they name now is none it judged. Any other
 * change after it (a later rename following the IED or the device they name) leaves them judged as they were then.
 */
function writtenAfterRename(params: {
	rename: RenameByName
	after: readonly Scl.Operation[]
}): Set<string> {
	const { rename, after } = params
	const carriers = rename.referrers.flatMap(({ carrier }) =>
		'attribute' in carrier ? [carrier.attribute] : [],
	)
	const text = rename.referrers.some(({ carrier }) => 'text' in carrier)
	return new Set([
		...createdAfterRename({ after }),
		...changedAfterRename({ after, attributes: carriers, text }),
	])
}

/** Each record with the reason it is left: the IED link for a record naming its IED, else the renamed link. */
function withReasons(params: {
	named: readonly NamedRecord[]
	verdict: RenameVerdict
}): ByNameReferrerRecord[] {
	const { named, verdict } = params
	return named.map(function reasoned(candidate): ByNameReferrerRecord {
		const reason = verdict.iedLink && namesItsIed(candidate) ? verdict.iedLink : verdict.renamed
		return reason ? { ...candidate, reason } : candidate
	})
}

/** Whether a verdict leaves the reader something to read: the hook follows unless the renamed link is shared, the preview lists when one link is. */
function isWorthReading(params: { verdict: RenameVerdict; wanted: Wanted }): boolean {
	const { verdict, wanted } = params
	return wanted === 'followed' ? !verdict.renamed : !!(verdict.iedLink ?? verdict.renamed)
}

/** Whether a record names its IED by its name: not placed by its position (`ServerAt`, `@`). */
function namesItsIed(params: NamedRecord): boolean {
	const { referrer } = params
	return !('ancestor' in referrer.iedRole) && !holdsRelativeIedName(params)
}

/** Whether a record names its IED `@`, the IED it sits in, where its type admits it. */
function holdsRelativeIedName(params: NamedRecord): boolean {
	const { referrer, record } = params
	return (
		referrer.relative &&
		'attribute' in referrer.iedRole &&
		valueOf({ record, attribute: referrer.iedRole.attribute }) === RELATIVE_IED_NAME
	)
}

/** Whether no uuid of a pair carrying the part names the referrer's target: none set on a pair that applies to it. */
function isNamesOnly(params: { referrer: ByNameReferrer; record: AnyRawRecord }): boolean {
	const { referrer, record } = params
	return !referrer.uuidPairs.some(
		(pair) =>
			tuplePairApplies({ record, pair }) &&
			valueOf({ record, attribute: pair.attribute.uuid }) !== undefined,
	)
}

/** The value a referrer's carrier holds: its attribute, or its text. */
function carriedValue(params: {
	referrer: ByNameReferrer
	record: AnyRawRecord
}): string | undefined {
	const { referrer, record } = params
	return 'text' in referrer.carrier
		? record.value || undefined
		: valueOf({ record, attribute: referrer.carrier.attribute })
}

/** The records of a referrer's tag that may hold `value` in its carrier: looked up by the attribute, read whole for a text. */
async function readCarrying(
	query: Core.Query<Config>,
	params: { referrer: ByNameReferrer; value: string },
): Promise<Scl.RawRecord<Scl.ElementsOf>[]> {
	const { referrer, value } = params
	const { tagName, carrier } = referrer
	if ('attribute' in carrier) {
		return readByValue(query, { tagName, attribute: carrier.attribute, values: [value] })
	}
	const records = await query.getRecordsByTagName(tagName)
	return records.map((record) => toRawRecord(record))
}

/** The update writing the new name in place: the attribute keeps its position among the others. */
function inPlaceOperation(params: {
	record: Scl.RawRecord<Scl.ElementsOf>
	write: TupleReferenceWrite
}): Scl.Operation {
	const { record, write } = params
	return updatedOperation(
		record,
		record.attributes.map((attribute) => {
			const value = write.attributes[attribute.name]
			return value === undefined ? attribute : { ...attribute, value }
		}),
	)
}

/** The tags renamed by a naming kind. */
function tagsOfKind(params: { kind: NamingKind }): Set<string> {
	const { kind } = params
	return new Set(
		[...RENAMED_TAGS].flatMap(([tagName, renamed]) =>
			renamed.kind.kind === kind ? [tagName] : [],
		),
	)
}

/** The name an IED held at the rename: replayed, as the first operation after the rename found it; the hook's is now. */
function nameAtRename(params: {
	record: AnyRawRecord
	rename: RenameByName
	transaction: readonly Scl.Operation[]
}): string | undefined {
	const { record, rename, transaction } = params
	const { after } = renameWindow({ operations: transaction, at: rename.at })
	return valueOf({ record: stateAtRename({ after, record }), attribute: IED_NAMING.attribute })
}

function valueOf(params: { record: AnyRawRecord; attribute: string }): string | undefined {
	const { record, attribute } = params
	return readAttribute({ record, name: attribute, defaults: 'none', fullObject: true })?.value
}
