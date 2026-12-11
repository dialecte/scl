import {
	attributeValueOf,
	holdersInTransaction,
	recordsInTransaction,
	createStateTimeline,
	recordsOfOperation,
} from './name-holders-in-transaction'
import { updatedOperation } from './record-ops'
import { readByValue, readVerdict } from './rename-by-name-ambiguity'
import {
	BY_NAME_REFERRERS,
	IED_NAMING,
	NAMING_PREFIXES,
	NAMING_SCOPES,
	RENAMED_TAGS,
} from './rename-by-name.constants'
import { tupleWriteOperation } from './tuple-names-operation'

import { toRawRecord } from '@dialecte/core/helpers'

import { IED_TAG, LOGICAL_DEVICE_TAG } from '@/v2019C1/constants/element-tags.constants'
import { RELATIVE_IED_NAME } from '@/v2019C1/constants/naming'
import { classifyIed, iedKindOf } from '@/v2019C1/extensions/lifecycle/ied/classify-ieds'
import { REAL_DEVICE_FILE_EXTENSION } from '@/v2019C1/extensions/lifecycle/ied/classify-ieds.constants'
import { iedNameOf } from '@/v2019C1/extensions/reference/query/ied-tuple/ied-name-of'
import { tuplePairApplies } from '@/v2019C1/extensions/reference/query/ied-tuple/tuple-pair-applies'

import type {
	AddressChain,
	ByNameReferrer,
	ByNameReferrerRecord,
	NotFollowedReferrerTag,
	NamedPart,
	NamedRecord,
	NamingKind,
	NamingAttribute,
	NamingKindDescriptor,
	NotFollowedReason,
	PreviewReads,
	RenameByName,
	RenameByNameParams,
	RenameByNameRead,
	RenamedChain,
	RenamedInTransaction,
	RenameLeftReference,
	RenamesLeft,
	RenameVerdict,
	ReferrerRecords,
} from './rename-by-name.types'
import type { Scl, Config } from '@/v2019C1/config'
import type { IedKind } from '@/v2019C1/extensions/lifecycle/ied/classify-ieds.types'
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
 * the commit's preview lists it (`readRenamesLeft`). A reference placed by its position (a `ServerAt`, an
 * `iedName="@"`) names no IED, so another IED holding its IED's name leaves it decidable.
 */
export async function followRenameByName(
	query: Core.Query<Config>,
	params: RenameByNameParams,
): Promise<Scl.Operation[]> {
	const rename = readRename(params)
	const read = rename && (await readRenameByName(query, { ...params, rename }))
	if (!read) return []
	const { referrers } = read
	return referrers.flatMap(function followed({ referrer, record, reason }): Scl.Operation[] {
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
	params: RenameByNameParams & { rename: RenameByName },
): Promise<RenameByNameRead | undefined> {
	const { rename } = params
	const read =
		rename.kind.kind === 'ied'
			? await readIedRename(query, { ...params, rename })
			: rename.kind.context.every((part) => part === 'ied')
				? await readAccessPointRename(query, { ...params, rename })
				: await readAddressRename(query, { ...params, rename })
	return read && { rename, referrers: read }
}

/** The rename an update is: a renamed tag a referrer follows, its identity attribute changed, both values set. */
function readRename(params: RenameByNameParams): RenameByName | undefined {
	const { oldRecord, newRecord } = params
	const renamedTag = RENAMED_TAGS.get(newRecord.tagName)
	if (!renamedTag) return undefined
	const { attribute } = renamedTag
	const oldValue = attributeValueOf({ record: oldRecord, attribute })
	const newValue = attributeValueOf({ record: newRecord, attribute })
	if (!oldValue || !newValue || oldValue === newValue) return undefined
	return { ...renamedTag, renamed: newRecord, oldValue, newValue }
}

/**
 * An IED's rename: the IEDs holding the old or the new name first (one lookup), judged; then, for a specification IED,
 * its specified namings; then the referrers in registry order, at once. The referrers naming it by their own IED
 * attribute or text, nothing else to read.
 */
async function readIedRename(
	query: Core.Query<Config>,
	params: RenameByNameParams & { rename: RenameByName },
): Promise<ByNameReferrerRecord[] | undefined> {
	const { rename, transaction } = params
	const holders = await readByValue(query, {
		tagName: rename.renamed.tagName,
		attribute: rename.attribute,
		values: [rename.oldValue, rename.newValue],
	})
	const verdict = await readVerdict(query, { rename, chain: { holders }, transaction })
	if (verdict.renamed) return undefined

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
	const named = keepNamesOnly({ found }).filter(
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
	params: RenameByNameParams & { rename: RenameByName },
): Promise<ByNameReferrerRecord[] | undefined> {
	const { rename, transaction } = params
	const [step] = rename.scope.selector
	if (!rename.renamed.parent) return undefined
	const ied = await query.getRecord(rename.renamed.parent)
	const iedName = ied && attributeValueOf({ record: ied, attribute: IED_NAMING.attribute })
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
	if (verdict.renamed) return undefined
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
	if (verdict.iedLink && positionalRefs.length === 0 && !holdsRelative) return undefined

	// a shared IED name leaves every referrer naming the IED: only those placed by position are read
	const lookUpByName = !verdict.iedLink
	const found = await readAccessPointReferrers(query, {
		rename,
		positional: { referrers: positional, refs: positionalRefs },
		relative: { referrers: relative, records: relativeRecords },
		lookUpByName,
	})
	const candidates = keepNamesOnly({ found }).filter(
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
	params: RenameByNameParams & { rename: RenameByName },
): Promise<ByNameReferrerRecord[] | undefined> {
	const { rename, transaction } = params
	const lookups = await Promise.all(
		rename.referrers.map(function lookUp(referrer) {
			return readCarrying(query, { referrer, value: rename.oldValue })
		}),
	)
	const found = rename.referrers.map((referrer, at) => ({ referrer, records: lookups[at] ?? [] }))
	const candidates = keepNamesOnly({ found })
	if (candidates.length === 0) return undefined

	const chain = await readAddressChain(query, { rename, transaction })
	const { iedName } = chain
	if (!iedName) return undefined
	const parents = await query.any.getRecords(
		candidates.flatMap(({ record }) => (record.parent ? [record.parent] : [])),
	)
	const parentsById = new Map(
		parents.flatMap((parent): [string, AnyRawRecord][] => (parent ? [[parent.id, parent]] : [])),
	)
	const named = candidates.filter(function namesTheChain({ referrer, record }) {
		const parent = record.parent ? parentsById.get(record.parent.id) : undefined
		if (!parent) return false
		if (iedNameOf({ role: referrer.iedRole, record, ancestry: [parent] }) !== iedName) return false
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
	const iedName = ied && attributeValueOf({ record: ied, attribute: IED_NAMING.attribute })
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
	return { ied, iedName, holder, holders, logicalDevice, controlBlocks }
}

/**
 * The ancestors of the renamed element up to its IED, as they stand now: an element moved to another IED after its
 * rename is judged in its new place. A renamed element the transaction deleted afterwards is climbed from its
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
 * rename), or the name of a control block of its kind in the LN0 (a logical device rename).
 */
function namesTheContext(params: {
	referrer: ByNameReferrer
	record: AnyRawRecord
	chain: AddressChain
}): boolean {
	const { referrer, record, chain } = params
	const { lDevice, controlBlock } = referrer.contextAttributes
	if (lDevice !== undefined) {
		const inst = attributeValueOf({ record, attribute: lDevice })
		const { logicalDevice } = chain
		if (inst === undefined || !logicalDevice) return false
		if (identityOf({ record: logicalDevice }) !== inst) return false
	}
	if (controlBlock !== undefined) {
		const name = attributeValueOf({ record, attribute: controlBlock })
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
	return attribute === undefined ? undefined : attributeValueOf({ record, attribute })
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

/** The records of each referrer that name their target by names alone, in referrer order. */
function keepNamesOnly(params: { found: readonly ReferrerRecords[] }): NamedRecord[] {
	return params.found.flatMap(({ referrer, records }) =>
		records.flatMap((record) => (isNamesOnly({ referrer, record }) ? [{ referrer, record }] : [])),
	)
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

/** Whether a record names its IED by its name: not placed by its position (`ServerAt`, `@`). */
function namesItsIed(params: NamedRecord): boolean {
	const { referrer } = params
	return !('ancestor' in referrer.iedRole) && !holdsRelativeIedName(params)
}

/** Whether a record names its IED `@`, the IED it sits in, where its type admits it. */
function holdsRelativeIedName(params: { referrer: ByNameReferrer; record: AnyRawRecord }): boolean {
	const { referrer, record } = params
	return (
		referrer.relative &&
		'attribute' in referrer.iedRole &&
		attributeValueOf({ record, attribute: referrer.iedRole.attribute }) === RELATIVE_IED_NAME
	)
}

/** Whether no uuid of a pair carrying the part names the referrer's target: none set on a pair that applies to it. */
function isNamesOnly(params: { referrer: ByNameReferrer; record: AnyRawRecord }): boolean {
	const { referrer, record } = params
	return !referrer.uuidPairs.some(
		(pair) =>
			tuplePairApplies({ record, pair }) &&
			attributeValueOf({ record, attribute: pair.attribute.uuid }) !== undefined,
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
		: attributeValueOf({ record, attribute: referrer.carrier.attribute })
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

/**
 * The references the transaction's renames left naming another element than before, for the commit's preview. For each
 * record a rename of the transaction touched (an IED, an access point, a control block, a logical device; one renamed
 * away and back included), the by-name references carrying one of the names it held over the log are compared: which
 * element did each name before the transaction (or at its creation, or its last write by the caller), and which does it
 * name at the end? The same element, or none both times, is quiet; another one, none, or several at the end is listed,
 * with the end state of the first part of its chain that changed (`<part>-held-by-another`, `-held-by-none`,
 * `-shared`). A reference is listed for an attribute only when a rename touched it: a rename of the element it named,
 * finding it on the old name with the rest of its chain naming that element's (the hook's test), or, for one the
 * transaction created or the caller wrote, a rename leaving or taking the name it then carried. A followed reference
 * whose element the transaction then deleted, carrying that element's last name, is quiet while nothing else holds it.
 *
 * The gate of each renamed record is read once: it is open when another element of its scope held one of its names
 * (before, during or at the end), another IED held its IED's name, the log created or the caller wrote a reference
 * carrying one of its names, or the record was deleted; closed, every reference that named it was followed and names
 * it still, and the gate costs the lookups of those holders alone. `open`: the references of the records whose gate is
 * open. `every`: with `gated`, the same (a record whose gate is closed is not read); ungated (the kept list of a guarded
 * IED, where the guard held the follow back), the references of every renamed record, each read once for both lists.
 * Records in the order of their first rename, then the referrers in registry order, then the order of the lookup; each
 * reference once per attribute in each list. `reads`: the preview's reads of the log ({@link createRenamePreviewReads}),
 * made for one preview.
 */
export async function readRenamesLeft(
	query: Core.Query<Config>,
	params: { reads: PreviewReads; gated: boolean },
): Promise<RenamesLeft> {
	const { reads, gated } = params
	const renamed = renamedInTransaction({ operations: reads.operations })
	const open = new Map<string, RenameLeftReference>()
	const every = new Map<string, RenameLeftReference>()
	for (const subject of renamed) {
		const isOpen = await isGateOpen({ reads, subject })
		if (!isOpen && gated) continue
		const left = await readLeftBy(query, { reads, subject })
		for (const entry of left) {
			const key = `${entry.record.id} ${entry.reference.attribute}`
			if (!every.has(key)) every.set(key, entry)
			if (isOpen && !open.has(key)) open.set(key, entry)
		}
	}
	return { open: [...open.values()], every: [...every.values()] }
}

/** Each record an update of the log renamed, with its renames, its names and its deletion, in the order of its first rename. */
function renamedInTransaction(params: {
	operations: readonly Scl.Operation[]
}): RenamedInTransaction[] {
	const { operations } = params
	const renamed = new Map<string, RenamedInTransaction>()
	operations.forEach(function collect(operation, at) {
		if (operation.status === 'deleted') {
			const known = renamed.get(operation.oldRecord.id)
			if (known) renamed.set(known.record.id, { ...known, deletedAt: at })
			return
		}
		if (operation.status !== 'updated') return
		const naming = RENAMED_TAGS.get(operation.newRecord.tagName)
		if (!naming) return
		const { attribute } = naming
		const oldValue = attributeValueOf({ record: operation.oldRecord, attribute })
		const newValue = attributeValueOf({ record: operation.newRecord, attribute })
		const known = renamed.get(operation.newRecord.id)
		const record = operation.newRecord
		if (!oldValue || !newValue || oldValue === newValue) {
			if (known) renamed.set(record.id, { ...known, record })
			return
		}
		const steps = [...(known?.steps ?? []), { at, oldValue, newValue }]
		const names = [...new Set([...(known?.names ?? [oldValue]), newValue])]
		renamed.set(record.id, { naming, record, steps, names, deletedAt: undefined })
	})
	return [...renamed.values()]
}

/**
 * The reads of the preview over the staged state, kept for every renamed record: the holders of a value (one lookup for
 * the values not read yet), records (one read for those not read yet; the log's last state for one the transaction
 * deleted), the ancestors of records up to their IED (through the log's records first, then one ancestors read for
 * those not climbed yet) and the IED a record sits in, a record's state at a point of the log and the log's records of
 * a tag (each indexed once). Made for one preview of one staged state: a later write of the transaction asks
 * for new reads.
 */
export function createRenamePreviewReads(
	query: Core.Query<Config>,
	params: { operations: readonly Scl.Operation[] },
): PreviewReads {
	const { operations } = params
	const logged = recordsInTransaction({ operations })
	const loggedByTag = new Map<string, AnyRawRecord[]>()
	for (const record of logged.values()) {
		loggedByTag.set(record.tagName, [...(loggedByTag.get(record.tagName) ?? []), record])
	}
	function loggedOf(read: { tagName: string }): readonly AnyRawRecord[] {
		return loggedByTag.get(read.tagName) ?? []
	}
	return {
		operations,
		logged,
		byValue: createByValueReads(query),
		...createRecordReads(query, { logged }),
		...createAncestorReads(query, { logged }),
		stateAt: createStateTimeline({ operations }),
		loggedOf,
	}
}

/** The holders of values in the staged state, kept per tag, attribute and value: one lookup for those not read yet. */
function createByValueReads(query: Core.Query<Config>): PreviewReads['byValue'] {
	const holders = new Map<string, Promise<AnyRawRecord[]>>()
	return async function byValue(read) {
		const { tagName, attribute, values } = read
		function keyOf(params: { value: string }): string {
			return `${tagName} ${attribute} ${params.value}`
		}
		const missing = [...new Set(values)].filter((value) => !holders.has(keyOf({ value })))
		if (missing.length > 0) {
			const found = readByValue(query, { tagName, attribute, values: missing })
			for (const value of missing) {
				holders.set(
					keyOf({ value }),
					found.then((all) =>
						all.filter((record) => attributeValueOf({ record, attribute }) === value),
					),
				)
			}
		}
		const lists = await Promise.all(values.map((value) => holders.get(keyOf({ value })) ?? []))
		return [...new Map(lists.flat().map((record) => [record.id, record])).values()]
	}
}

/** Records of the staged state, kept by id: one read for those not read yet, the log's last state for a deleted one. */
function createRecordReads(
	query: Core.Query<Config>,
	params: { logged: ReadonlyMap<string, AnyRawRecord> },
): Pick<PreviewReads, 'record' | 'records'> {
	const { logged } = params
	const known = new Map<string, Promise<AnyRawRecord | undefined>>()
	function records(read: {
		refs: readonly AnyRawRecord['parent'][]
	}): Promise<(AnyRawRecord | undefined)[]> {
		const missing = [
			...new Map(
				read.refs.flatMap((ref) => (ref && !known.has(ref.id) ? [[ref.id, ref] as const] : [])),
			).values(),
		]
		if (missing.length > 0) {
			const reading = query.any.getRecords(missing)
			missing.forEach(function keep(ref, index) {
				known.set(
					ref.id,
					reading.then((found): AnyRawRecord | undefined => found[index] ?? logged.get(ref.id)),
				)
			})
		}
		return Promise.all(
			read.refs.map((ref) => (ref && known.get(ref.id)) || Promise.resolve(undefined)),
		)
	}
	async function record(read: { ref: AnyRawRecord['parent'] }): Promise<AnyRawRecord | undefined> {
		const [found] = await records({ refs: [read.ref] })
		return found
	}
	return { record, records }
}

/**
 * The ancestors of records up to their IED, kept by id, from where each sits now: through the log's records while it
 * holds the parent, then one read up the staged state for every record not climbed yet; and the IED a record sits in.
 */
function createAncestorReads(
	query: Core.Query<Config>,
	params: { logged: ReadonlyMap<string, AnyRawRecord> },
): Pick<PreviewReads, 'ancestorsOf' | 'iedOf'> {
	const { logged } = params
	const known = new Map<string, Promise<readonly AnyRawRecord[]>>()
	async function ancestorsOf(read: {
		records: readonly AnyRawRecord[]
	}): Promise<ReadonlyMap<string, readonly AnyRawRecord[]>> {
		const missing = [
			...new Map(
				read.records.flatMap((start) => (known.has(start.id) ? [] : [[start.id, start] as const])),
			).values(),
		]
		const climbs = missing.map((start) =>
			climbLogged({ start: logged.get(start.id) ?? start, logged }),
		)
		const stored = climbs.filter((climb) => climb.top.tagName !== IED_TAG)
		const reading =
			stored.length > 0
				? query.any.findAncestorsOfEach(stored.map((climb) => climb.top))
				: Promise.resolve([])
		climbs.forEach(function keep(climb, index) {
			const at = stored.indexOf(climb)
			const start = missing[index]
			if (!start) return
			known.set(
				start.id,
				reading.then((found) => [...climb.above, ...(at < 0 ? [] : (found[at] ?? []))]),
			)
		})
		const entries = await Promise.all(
			read.records.map(async (start) => [start.id, (await known.get(start.id)) ?? []] as const),
		)
		return new Map(entries)
	}
	async function iedOf(read: { record: AnyRawRecord }): Promise<AnyRawRecord | undefined> {
		const { record: start } = read
		if (start.tagName === IED_TAG) return start
		const ancestors = await ancestorsOf({ records: [start] })
		return ancestors.get(start.id)?.find((ancestor) => ancestor.tagName === IED_TAG)
	}
	return { ancestorsOf, iedOf }
}

/**
 * The log's records above a record, up to its IED, while the log holds the parent, and the highest record reached: the
 * staged state is read from there.
 */
function climbLogged(params: { start: AnyRawRecord; logged: ReadonlyMap<string, AnyRawRecord> }): {
	above: AnyRawRecord[]
	top: AnyRawRecord
} {
	const { start, logged } = params
	const above: AnyRawRecord[] = []
	let top = start
	while (top.tagName !== IED_TAG && top.parent) {
		const parent = logged.get(top.parent.id)
		if (!parent) break
		above.push(parent)
		top = parent
	}
	return { above, top }
}

/**
 * Whether a renamed record is worth reading: it was deleted; the log created or the caller wrote a reference of its kind
 * carrying one of its names; another element of its scope held one of its names before, during or at the end; or so did
 * another element of the scope of a part above it: another IED a name its IED held (the access point, control block and
 * logical device kinds), another logical device of the IED an inst its device held (the control block kind).
 */
async function isGateOpen(params: {
	reads: PreviewReads
	subject: RenamedInTransaction
}): Promise<boolean> {
	const { reads, subject } = params
	if (subject.deletedAt !== undefined) return true
	if (await writesNaming({ reads, subject })) return true
	const { record, names } = subject
	if (await isNameHeldByAnother({ reads, record, names })) return true
	const above = await partsAbove({ reads, subject })
	for (const part of above) {
		if (
			await isNameHeldByAnother({
				reads,
				record: part,
				names: namesOverLog({ reads, record: part }),
			})
		) {
			return true
		}
	}
	return false
}

/**
 * The records of the parts of a renamed record's chain above it, from one read of its ancestors: its IED (all but the
 * IED kind), and the logical device whose LN0 holds a control block (the control block kind: another device of the IED
 * once holding its inst makes the block's device address read another device).
 */
async function partsAbove(params: {
	reads: PreviewReads
	subject: RenamedInTransaction
}): Promise<AnyRawRecord[]> {
	const { reads, subject } = params
	const { naming, record } = subject
	if (naming.kind.kind === 'ied') return []
	const ancestries = await reads.ancestorsOf({ records: [record] })
	const ancestors = ancestries.get(record.id) ?? []
	const tags = naming.kind.part === 'controlBlock' ? [IED_TAG, LOGICAL_DEVICE_TAG] : [IED_TAG]
	return tags.flatMap((tagName) => ancestors.find((ancestor) => ancestor.tagName === tagName) ?? [])
}

/** Every name a record of a renamed tag held over the log and holds now. */
function namesOverLog(params: { reads: PreviewReads; record: AnyRawRecord }): string[] {
	const { reads, record } = params
	const naming = RENAMED_TAGS.get(record.tagName)
	if (!naming) return []
	const states = [
		record,
		...reads.operations.flatMap((operation) => recordsOfOperation({ operation })),
	]
	return [
		...new Set(
			states
				.filter((state) => state.id === record.id)
				.flatMap((state) => attributeValueOf({ record: state, attribute: naming.attribute }) ?? []),
		),
	]
}

/** Whether another element of a renamed tag's record scope held one of the names, in the log or at the end. */
async function isNameHeldByAnother(params: {
	reads: PreviewReads
	record: AnyRawRecord
	names: readonly string[]
}): Promise<boolean> {
	const { reads, record, names } = params
	const naming = RENAMED_TAGS.get(record.tagName)
	const tagName = [...NAMING_SCOPES.keys()].find((named) => named === record.tagName)
	if (!naming || !tagName) return false
	return isHeldByAnother({ reads, record, tagName, attribute: naming.attribute, names })
}

/** Whether another element of the record's scope held one of the names, in the log or in the staged state. */
async function isHeldByAnother(params: {
	reads: PreviewReads
	record: AnyRawRecord
	tagName: Scl.ElementsOf
	attribute: string
	names: readonly string[]
}): Promise<boolean> {
	const { reads, record, tagName, attribute, names } = params
	if (names.length === 0) return false
	const now = await reads.byValue({ tagName, attribute, values: names })
	const logged = holdersInTransaction({ operations: reads.operations, tagName, attribute, names })
	const others = [...now, ...logged].filter((other) => other.id !== record.id)
	if (others.length === 0) return false
	const [scope, ...keys] = await scopeKeysOf({ reads, records: [record, ...others] })
	return keys.some((key) => key === scope)
}

/**
 * What each record's scope is told by, in their order: the document for an IED, the IED for an access point (its parent)
 * and a logical device (climbed, every device in one read of ancestors), the LN0 for a control block (its parent).
 */
async function scopeKeysOf(params: {
	reads: PreviewReads
	records: readonly AnyRawRecord[]
}): Promise<string[]> {
	const { reads, records } = params
	function scopeOf(record: AnyRawRecord): 'document' | 'parent' | 'ied' {
		const naming = RENAMED_TAGS.get(record.tagName)
		if (!naming || naming.scope.selector.length === 0 || naming.kind.kind === 'ied')
			return 'document'
		return naming.scope.selector.length === 1 ? 'parent' : 'ied'
	}
	const climbed = records.filter((record) => scopeOf(record) === 'ied')
	const ancestries = await reads.ancestorsOf({ records: climbed })
	return records.map(function keyOf(record) {
		const scope = scopeOf(record)
		if (scope === 'document') return ''
		if (scope === 'parent') return record.parent?.id ?? ''
		const ancestors = ancestries.get(record.id) ?? []
		return ancestors.find((ancestor) => ancestor.tagName === IED_TAG)?.id ?? ''
	})
}

/**
 * Whether the log created, or the caller wrote, a reference of the record's kind carrying one of its names: its own
 * by-name attributes, or the IED name its parent gives an address (the parent's write, a reference of the referrer's tag
 * under it carrying the name).
 */
async function writesNaming(params: {
	reads: PreviewReads
	subject: RenamedInTransaction
}): Promise<boolean> {
	const { reads, subject } = params
	const { operations } = reads
	const { naming, names } = subject
	function carriesAName(params: { referrer: ByNameReferrer; record: AnyRawRecord }): boolean {
		const value = carriedValue(params)
		return value !== undefined && names.includes(value)
	}
	for (const [at, operation] of operations.entries()) {
		if (operation.status === 'deleted') continue
		const record = operation.newRecord
		const own = naming.referrers.find((candidate) => candidate.tagName === record.tagName)
		if (own && carriesAName({ referrer: own, record })) {
			const { own: attributes } = referrerNamingOf({ referrer: own, kind: naming.kind })
			if (operation.status === 'created' || isCallerWrite({ operations, at, attributes }))
				return true
		}
		const children = naming.referrers.flatMap(function childrenOf(referrer) {
			const { parent } = referrerNamingOf({ referrer, kind: naming.kind })
			if (parent.length === 0 || !isCallerWrite({ operations, at, attributes: parent })) return []
			return record.children
				.filter((child) => child.tagName === referrer.tagName)
				.map((child) => ({ referrer, child }))
		})
		if (children.length === 0) continue
		const states = await reads.records({ refs: children.map(({ child }) => child) })
		const named = children.some(function carries({ referrer }, index) {
			const state = states[index]
			return state !== undefined && carriesAName({ referrer, record: state })
		})
		if (named) return true
	}
	return false
}

/**
 * Whether the update at `at` is the caller's write of one of the given attributes of its record (`null`: its text), not
 * a follow: a change from a value to another that an earlier rename of the log made, of a tag the attribute names, is
 * the hook's. A change of any other attribute (a description) is none.
 */
function isCallerWrite(params: {
	operations: readonly Scl.Operation[]
	at: number
	attributes: readonly NamingAttribute[]
}): boolean {
	const { operations, at, attributes } = params
	const operation = operations[at]
	if (operation?.status !== 'updated') return false
	const { oldRecord, newRecord } = operation
	return attributes.some(function writes({ attribute, tags }) {
		const before =
			attribute === null ? oldRecord.value : attributeValueOf({ record: oldRecord, attribute })
		const after =
			attribute === null ? newRecord.value : attributeValueOf({ record: newRecord, attribute })
		if (before === after) return false
		return !isFollowOf({ operations, before: at, oldValue: before, newValue: after, tags })
	})
}

/**
 * The attributes a referrer of a kind names its target by (`null`: its text), each with the tags whose rename it
 * follows: on its own record, its carrier (the kind's renamed tags), the IED it names and its context (a logical
 * device, a control block); on its parent, the IED name an address reads there.
 */
function referrerNamingOf(params: { referrer: ByNameReferrer; kind: NamingKindDescriptor }): {
	own: NamingAttribute[]
	parent: NamingAttribute[]
} {
	const { referrer, kind } = params
	const { carrier, iedRole, contextAttributes } = referrer
	const ied = [IED_TAG]
	const role: NamingAttribute[] =
		'attribute' in iedRole
			? [{ attribute: iedRole.attribute, tags: ied }]
			: 'text' in iedRole
				? [{ attribute: null, tags: ied }]
				: []
	const { lDevice, controlBlock } = contextAttributes
	const context: NamingAttribute[] = [
		...(lDevice === undefined
			? []
			: [{ attribute: lDevice, tags: tagsOfPart({ part: 'lDevice' }) }]),
		...(controlBlock === undefined
			? []
			: [{ attribute: controlBlock, tags: tagsOfPart({ part: 'controlBlock' }) }]),
	]
	const own: NamingAttribute[] = [
		{
			attribute: 'text' in carrier ? null : carrier.attribute,
			tags: tagsOfPart({ part: kind.part }),
		},
		...role,
		...context,
	]
	const parent =
		'parentAttribute' in iedRole ? [{ attribute: iedRole.parentAttribute, tags: ied }] : []
	return { own, parent }
}

/** The renamed tags naming a part (`IED`; `AccessPoint`; `LDevice`; the control blocks). */
function tagsOfPart(params: { part: NamedPart }): string[] {
	const { part } = params
	return [...RENAMED_TAGS].flatMap(([tagName, naming]) =>
		naming.kind.part === part ? [tagName] : [],
	)
}

/**
 * Whether a rename of one of `tags` before `before` in the log changed a name from `oldValue` to `newValue`: a write
 * matching it follows it.
 */
function isFollowOf(params: {
	operations: readonly Scl.Operation[]
	before: number
	oldValue: string | undefined
	newValue: string | undefined
	tags: readonly string[]
}): boolean {
	const { operations, before, oldValue, newValue, tags } = params
	if (oldValue === undefined || newValue === undefined) return false
	return operations.slice(0, before).some(function renamesThat(operation) {
		if (operation.status !== 'updated' || !tags.includes(operation.newRecord.tagName)) return false
		const naming = RENAMED_TAGS.get(operation.newRecord.tagName)
		if (!naming) return false
		return (
			attributeValueOf({ record: operation.oldRecord, attribute: naming.attribute }) === oldValue &&
			attributeValueOf({ record: operation.newRecord, attribute: naming.attribute }) === newValue
		)
	})
}

/**
 * The references a renamed record's renames left naming another element: each referrer of its kind looked up on every
 * name it held (one lookup per tag; a specification IED's specified namings when it is one), kept when it names its
 * target by names alone, then judged before and after.
 */
async function readLeftBy(
	query: Core.Query<Config>,
	params: { reads: PreviewReads; subject: RenamedInTransaction },
): Promise<RenameLeftReference[]> {
	const { reads, subject } = params
	const { naming, names } = subject
	const specification =
		naming.kind.kind === 'ied' &&
		naming.referrers.some((referrer) => referrer.onlyFor === 'specification-ied')
			? (await readRenamedIedKind(query, { reads, subject })) === 'specification'
			: false
	const referrers = naming.referrers.filter(
		(referrer) => referrer.onlyFor === undefined || specification,
	)
	const lookups = await Promise.all(
		referrers.map(function lookUp(referrer) {
			return readCarryingAny(query, { referrer, values: names })
		}),
	)
	const candidates = referrers.flatMap((referrer, at) =>
		(lookups[at] ?? []).flatMap((record) => {
			const value = carriedValue({ referrer, record })
			return isNamesOnly({ referrer, record }) && value !== undefined && names.includes(value)
				? [{ referrer, record }]
				: []
		}),
	)
	const judged = await Promise.all(
		candidates.map(function judge(candidate) {
			return judgeCandidate({ reads, subject, ...candidate })
		}),
	)
	return judged.flatMap((entry) => (entry ? [entry] : []))
}

// dialecte-allow duplicate-read: classifyIed reads an IED the store holds; this reads one the transaction deleted, on the log
/**
 * The kind of a renamed IED: read on the document, or, for one the transaction deleted, on the log's last state of its
 * own source file lists (deleted with it) and the document's file type, by the same rule.
 */
async function readRenamedIedKind(
	query: Core.Query<Config>,
	params: { reads: PreviewReads; subject: RenamedInTransaction },
): Promise<IedKind | undefined> {
	const { reads, subject } = params
	const ied = subject.record
	if (subject.deletedAt === undefined) {
		return classifyIed(query, { ied: { tagName: IED_TAG, id: ied.id } })
	}
	const { extension } = await query.getDocumentInfo()
	const logged = [...reads.logged.values()]
	const lists = new Set(
		logged.flatMap((record) =>
			record.tagName === 'IEDSourceFiles' && record.parent?.id === ied.id ? [record.id] : [],
		),
	)
	const fileTypes = logged.flatMap((record) =>
		record.tagName === 'SclFileReference' && record.parent && lists.has(record.parent.id)
			? (attributeValueOf({ record, attribute: 'fileType' }) ?? [])
			: [],
	)
	return iedKindOf({
		inIcdFile: extension.toLowerCase() === REAL_DEVICE_FILE_EXTENSION,
		fileTypes,
	})
}

/** The records of a referrer's tag holding one of the values in its carrier: one lookup, the whole tag for a text. */
async function readCarryingAny(
	query: Core.Query<Config>,
	params: { referrer: ByNameReferrer; values: readonly string[] },
): Promise<Scl.RawRecord<Scl.ElementsOf>[]> {
	const { referrer, values } = params
	const { tagName, carrier } = referrer
	if ('attribute' in carrier) {
		return readByValue(query, { tagName, attribute: carrier.attribute, values })
	}
	const records = await query.getRecordsByTagName(tagName)
	return records.map((record) => toRawRecord(record))
}

/**
 * A candidate judged: the point of the log it is judged from (before the transaction, its creation, or the caller's
 * last write of it), whether a rename of the subject touched it, and its chain then and at the end. Listed when its own
 * part names another element at the end, but a followed reference whose element was deleted.
 */
async function judgeCandidate(params: {
	reads: PreviewReads
	subject: RenamedInTransaction
	referrer: ByNameReferrer
	record: Scl.RawRecord<Scl.ElementsOf>
}): Promise<RenameLeftReference | undefined> {
	const { reads, subject, referrer, record } = params
	const { kind } = subject.naming
	const from = judgedFrom({ operations: reads.operations, record, referrer, kind })
	const end = reads.operations.length - 1
	const [before, after] = await Promise.all([
		chainAt({ reads, record, referrer, kind, at: from }),
		chainAt({ reads, record, referrer, kind, at: end }),
	])
	const own = before.length - 1
	if (sameIds({ first: before[own], second: after[own] })) return undefined
	const touched =
		from < 0
			? (before[own]?.has(subject.record.id) ?? false) &&
				(await isTouchedAtRename({ reads, subject, referrer, record }))
			: isTouchedAfterWrite({ reads, subject, referrer, record, from })
	if (!touched) return undefined
	if (
		await isDeletedAfterFollow({ reads, referrer, record, before: before[own], after: after[own] })
	) {
		return undefined
	}
	const parts = chainPartsOf({ kind })
	const changed = parts.findIndex((_part, at) => !sameIds({ first: before[at], second: after[at] }))
	const part = parts[changed] ?? kind.part
	const held = after[changed]?.size ?? 0
	const reason: NotFollowedReason = `${NAMING_PREFIXES[part]}-${held === 0 ? 'held-by-none' : held === 1 ? 'held-by-another' : 'shared'}`
	return {
		record,
		follow: attributeValueOf({ record: subject.record, attribute: subject.naming.attribute }) ?? '',
		reference: {
			element: { tagName: referrer.tagName, id: record.id },
			attribute: 'text' in referrer.carrier ? 'value' : referrer.carrier.attribute,
			value: carriedValue({ referrer, record }) ?? '',
			reason,
		},
	}
}

/**
 * The point of the log a reference is judged from: its creation, or the caller's last write of what it names its target
 * by (its carrier, the IED it names, its context, or the IED name its parent gives an address), a follow excepted; else
 * before the transaction (`-1`). A move is no write: the IED a reference names by where it sits is read where it sits
 * now on both sides, so a move alone never makes the two differ. A change that a move to another IED would mask is
 * never committed: the commit refuses such a move of a tuple target (`MOVE_NOT_FOLLOWED`), so it is read only in the
 * preview of a transaction the commit refuses.
 */
function judgedFrom(params: {
	operations: readonly Scl.Operation[]
	record: AnyRawRecord
	referrer: ByNameReferrer
	kind: NamingKindDescriptor
}): number {
	const { operations, record, referrer, kind } = params
	const { own, parent } = referrerNamingOf({ referrer, kind })
	return operations.reduce(function latest(from, operation, at) {
		if (operation.status === 'created' && operation.newRecord.id === record.id) return at
		if (operation.status !== 'updated') return from
		const id = operation.newRecord.id
		const attributes = id === record.id ? own : id === record.parent?.id ? parent : []
		return attributes.length > 0 && isCallerWrite({ operations, at, attributes }) ? at : from
	}, -1)
}

/**
 * Whether a rename of the subject found the reference on the old name with the rest of its chain naming the subject's
 * (the hook's candidate test, on the log's state just before that rename): names alone, its carrier on the old value,
 * its chain then holding the subject; for a logical device, its control block name held under the device's LN0.
 */
async function isTouchedAtRename(params: {
	reads: PreviewReads
	subject: RenamedInTransaction
	referrer: ByNameReferrer
	record: AnyRawRecord
}): Promise<boolean> {
	const { reads, subject, referrer, record } = params
	const { kind } = subject.naming
	for (const step of subject.steps) {
		const at = step.at - 1
		const state = reads.stateAt({ at, record })
		if (!state || !isNamesOnly({ referrer, record: state })) continue
		if (carriedValue({ referrer, record: state }) !== step.oldValue) continue
		const chain = await chainAt({ reads, record, referrer, kind, at })
		if (!chain.at(-1)?.has(subject.record.id)) continue
		if (
			kind.kind === 'logicalDevice' &&
			!(await namesABlockOf({ reads, referrer, state, at, device: subject.record }))
		) {
			continue
		}
		return true
	}
	return false
}

/** Whether a rename of the subject after the reference's last write left or took the name it then carried. */
function isTouchedAfterWrite(params: {
	reads: PreviewReads
	subject: RenamedInTransaction
	referrer: ByNameReferrer
	record: AnyRawRecord
	from: number
}): boolean {
	const { reads, subject, referrer, record, from } = params
	return subject.steps.some(function leavesOrTakes(step) {
		if (step.at <= from) return false
		const state = reads.stateAt({ at: step.at - 1, record })
		const value = state && carriedValue({ referrer, record: state })
		return value === step.oldValue || value === step.newValue
	})
}

/**
 * Whether a reference naming one element before, deleted by the transaction, carries that element's last name while
 * nothing holds it at the end, or only elements created after the deletion: it followed the element, then lost it.
 */
async function isDeletedAfterFollow(params: {
	reads: PreviewReads
	referrer: ByNameReferrer
	record: AnyRawRecord
	before: ReadonlySet<string> | undefined
	after: ReadonlySet<string> | undefined
}): Promise<boolean> {
	const { reads, referrer, record, before, after } = params
	const [only, ...more] = [...(before ?? [])]
	if (only === undefined || more.length > 0) return false
	const { operations } = reads
	const deletedAt = operations.findIndex(
		(operation) => operation.status === 'deleted' && operation.oldRecord.id === only,
	)
	const element = reads.logged.get(only)
	const naming = element && RENAMED_TAGS.get(element.tagName)
	if (deletedAt < 0 || !element || !naming) return false
	const lastName = attributeValueOf({ record: element, attribute: naming.attribute })
	if (carriedValue({ referrer, record }) !== lastName) return false
	return [...(after ?? [])].every((id) =>
		operations.some(
			(operation, at) =>
				at > deletedAt && operation.status === 'created' && operation.newRecord.id === id,
		),
	)
}

/** The parts of the chain naming an element of a kind, from the IED down to the named part. */
function chainPartsOf(params: { kind: NamingKindDescriptor }): NamedPart[] {
	const { kind } = params
	// the control block a device's address names is no part above the device: only the IED and the device lead to a part
	const above = kind.context.flatMap((part): NamedPart[] => (part === 'controlBlock' ? [] : [part]))
	return [...new Set<NamedPart>([...above, kind.part])]
}

/**
 * The elements each part of a reference's chain names at a point of the log, from the IED down to the part of the kind:
 * the IEDs holding its IED name (its own IED when it is placed by position), the access points of those IEDs, their
 * logical devices holding its inst, the control blocks of those devices' LN0 holding its control block name.
 */
async function chainAt(params: {
	reads: PreviewReads
	record: AnyRawRecord
	referrer: ByNameReferrer
	kind: NamingKindDescriptor
	at: number
}): Promise<ReadonlySet<string>[]> {
	const { reads, record, referrer, kind, at } = params
	const state = reads.stateAt({ at, record })
	const parts = chainPartsOf({ kind })
	if (!state) return parts.map(() => new Set())
	const ieds = await namedIeds({ reads, record, state, referrer, at })
	const chain: ReadonlySet<string>[] = [ieds]
	for (const part of parts.slice(1)) {
		const value =
			part === kind.part
				? carriedValue({ referrer, record: state })
				: attributeValueOf({
						record: state,
						attribute:
							referrer.contextAttributes[part === 'lDevice' ? 'lDevice' : 'controlBlock'] ?? '',
					})
		const named = await namedBelow({
			reads,
			part,
			value,
			above: chain.at(-1) ?? new Set(),
			referrer,
			at,
		})
		chain.push(named)
	}
	return chain
}

/** The IEDs a reference names at a point of the log: by its IED name (its parent's for an address), or its own by position. */
async function namedIeds(params: {
	reads: PreviewReads
	record: AnyRawRecord
	state: AnyRawRecord
	referrer: ByNameReferrer
	at: number
}): Promise<ReadonlySet<string>> {
	const { reads, record, state, referrer, at } = params
	const role = referrer.iedRole
	if ('ancestor' in role || holdsRelativeIedName({ referrer, record: state })) {
		const own = await reads.iedOf({ record })
		return new Set(own ? [own.id] : [])
	}
	let name: string | undefined
	if ('text' in role) name = state.value || undefined
	else if ('parentAttribute' in role) {
		const parent = await reads.record({ ref: state.parent })
		const parentThen = parent && reads.stateAt({ at, record: parent })
		name = parentThen && attributeValueOf({ record: parentThen, attribute: role.parentAttribute })
	} else name = attributeValueOf({ record: state, attribute: role.attribute })
	const holders = await holdersAt({
		reads,
		tagName: IED_TAG,
		attribute: IED_NAMING.attribute,
		value: name,
		at,
	})
	return new Set(holders.map((holder) => holder.id))
}

/**
 * The elements of a part a value names at a point of the log, under the elements the part above names: an access point
 * of those IEDs, a logical device in them, a control block of the referrer's tags in the LN0 of those devices.
 */
async function namedBelow(params: {
	reads: PreviewReads
	part: NamedPart
	value: string | undefined
	above: ReadonlySet<string>
	referrer: ByNameReferrer
	at: number
}): Promise<ReadonlySet<string>> {
	const { reads, part, value, above, referrer, at } = params
	const tags = [...NAMING_SCOPES.keys()].flatMap((tagName) => {
		const naming = RENAMED_TAGS.get(tagName)
		return naming?.kind.part === part ? [{ tagName, attribute: naming.attribute }] : []
	})
	const targets = new Set(referrer.uuidPairs.flatMap((pair) => pair.target))
	const holders = await Promise.all(
		tags
			.filter(({ tagName }) => part !== 'controlBlock' || targets.has(tagName))
			.map(({ tagName, attribute }) => holdersAt({ reads, tagName, attribute, value, at })),
	)
	const every = holders.flat()
	const parts = await abovesOf({ reads, part, holders: every })
	return new Set(
		every.flatMap((holder, index) => {
			const parentId = parts[index]
			return parentId !== undefined && above.has(parentId) ? [holder.id] : []
		}),
	)
}

/**
 * The element of the part above each holder sits in, in their order, read where the holder sits now: an access point's
 * IED (its parent), a logical device's IED, a control block's device (every holder in one read of ancestors). Where it
 * sits now, as the IED a reference names by where it sits: a move alone changes neither side. Only a move the commit
 * refuses (`MOVE_NOT_FOLLOWED`: a holder of a tuple target moved to another IED) can mask a change there, in the preview
 * of a transaction that never commits.
 */
async function abovesOf(params: {
	reads: PreviewReads
	part: NamedPart
	holders: readonly AnyRawRecord[]
}): Promise<(string | undefined)[]> {
	const { reads, part, holders } = params
	// the log's last state of a holder it holds (its parent now, or its last one when deleted), else the staged holder
	const current = holders.map((holder) => reads.logged.get(holder.id) ?? holder)
	if (part === 'accessPoint') return current.map((holder) => holder.parent?.id)
	const tagName = part === 'lDevice' ? IED_TAG : LOGICAL_DEVICE_TAG
	const ancestries = await reads.ancestorsOf({ records: current })
	return current.map(function partOf(holder) {
		const ancestors = ancestries.get(holder.id) ?? []
		return ancestors.find((ancestor) => ancestor.tagName === tagName)?.id
	})
}

/** Whether a device address's control block name is held, just before the rename, by a control block of the device's LN0. */
async function namesABlockOf(params: {
	reads: PreviewReads
	referrer: ByNameReferrer
	state: AnyRawRecord
	at: number
	device: AnyRawRecord
}): Promise<boolean> {
	const { reads, referrer, state, at, device } = params
	const attribute = referrer.contextAttributes.controlBlock
	if (attribute === undefined) return true
	const blocks = await namedBelow({
		reads,
		part: 'controlBlock',
		value: attributeValueOf({ record: state, attribute }),
		above: new Set([device.id]),
		referrer,
		at,
	})
	return blocks.size > 0
}

/**
 * The records of a tag holding a value in an attribute at a point of the log: the staged holders and the log's records of
 * the tag, each read at that point.
 */
async function holdersAt(params: {
	reads: PreviewReads
	tagName: Scl.ElementsOf
	attribute: string
	value: string | undefined
	at: number
}): Promise<AnyRawRecord[]> {
	const { reads, tagName, attribute, value, at } = params
	if (value === undefined) return []
	const now = await reads.byValue({ tagName, attribute, values: [value] })
	const candidates = new Map(now.map((record) => [record.id, record]))
	for (const record of reads.loggedOf({ tagName })) {
		if (!candidates.has(record.id)) candidates.set(record.id, record)
	}
	return [...candidates.values()].flatMap((record) => {
		const state = reads.stateAt({ at, record })
		return state && attributeValueOf({ record: state, attribute }) === value ? [state] : []
	})
}

/** Whether two sets of ids hold the same ids. */
function sameIds(params: {
	first: ReadonlySet<string> | undefined
	second: ReadonlySet<string> | undefined
}): boolean {
	const first = params.first ?? new Set<string>()
	const second = params.second ?? new Set<string>()
	return first.size === second.size && [...first].every((id) => second.has(id))
}
