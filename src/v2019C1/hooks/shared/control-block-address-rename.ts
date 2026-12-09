import {
	changedAfterRename,
	createdAfterRename,
	holdersInTransaction,
	recordsInTransaction,
	splitAtRename,
	valuesHeldInTransaction,
} from './name-holders-in-transaction'
import { tupleWriteOperation } from './tuple-names-operation'

import { toRawRecord } from '@dialecte/core/helpers'

import { getIdentityFields } from '@/v2019C1/extensions/lifecycle/constraints/identity-fields'
import { iedNameOf } from '@/v2019C1/extensions/reference/query/ied-tuple/ied-name-of'
import { TUPLE_TARGET_KINDS } from '@/v2019C1/extensions/reference/query/ied-tuple/ied-tuple.constants'
import { readAttribute } from '@/v2019C1/helpers'
import {
	ADDRESS_NAMING_BY_TAG,
	ADDRESS_TAGS_BY_CONTROL_BLOCK,
} from '@/v2019C1/hooks/before-commit/moves.constants'

import type { NotFollowedReference } from './access-point-name-rename.types'
import type {
	AddressTarget,
	ControlBlockAddressNotFollowedReason,
	ControlBlockAddressRename,
	ControlBlockAddressRenameParams,
	ControlBlockAddressRenameRead,
	NamesOnlyAddress,
} from './control-block-address-rename.types'
import type { Scl, Config } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'
import type { AnyRawRecord } from '@dialecte/core'

/**
 * When a control block or a logical device is renamed, the addresses (`GSE`, `SMV`: the tuple references reading their IED
 * from their `ConnectedAP`) naming it by `ldInst` and `cbName` alone, with no `cbUuid`, follow its new name: they have no
 * element to read the names from, so the names are the whole reference. A control block rename writes the `cbName` of the
 * addresses of its kind naming its old name under its logical device; a logical device rename writes the `ldInst` of the
 * addresses naming a control block of that device. Every `ConnectedAP` of the IED counts (any access point, any
 * subnetwork); an address of another IED, another logical device or the other kind is not touched.
 *
 * Nothing follows while the names cannot tell the element from another one: another IED holds the name of the IED,
 * another control block of the same kind in the same LN0 held the old name, or another logical device of the IED held
 * the old `inst` ({@link listControlBlockAddressRenameNotFollowed}). Another element holds a name when it holds it now
 * or held it at any point of the transaction (`holdersInTransaction`), so a later rename of the transaction never takes
 * an address an earlier one left. The addresses with a `cbUuid` follow by it. Reads one lookup of each address tag by
 * the old name, and nothing more while none names it without a uuid; nothing for any other rename.
 */
export async function followControlBlockAddressRenameByName(
	query: Core.Query<Config>,
	params: ControlBlockAddressRenameParams,
): Promise<Scl.Operation[]> {
	const read = await readControlBlockAddressRename(query, params)
	if (!read || read.notFollowedReason) return []
	const { rename, addresses } = read
	return addresses.map(function followed({ record, attribute }) {
		return tupleWriteOperation({
			record,
			write: { attributes: { [attribute]: rename.newValue }, value: undefined },
		})
	})
}

/**
 * The addresses a rename of a control block or of a logical device left on the former name because the names could not
 * tell the element from another one (see {@link followControlBlockAddressRenameByName}), each with the reason. Nothing for
 * any other rename. Read from the staged state and the transaction's operations, by the commit's preview only: the
 * ambiguity is judged as the hook judged it, and an address the transaction wrote after the rename is none it left.
 */
export async function listControlBlockAddressRenameNotFollowed(
	query: Core.Query<Config>,
	params: ControlBlockAddressRenameParams,
): Promise<NotFollowedReference[]> {
	const read = await readControlBlockAddressRename(query, params)
	if (!read?.notFollowedReason) return []
	const { rename, addresses, notFollowedReason } = read
	return addresses.map(function listed({ target, record, attribute }): NotFollowedReference {
		return {
			element: { tagName: target.tagName, id: record.id },
			attribute,
			value: rename.oldValue,
			reason: notFollowedReason,
		}
	})
}

/** The addresses naming the renamed element by names alone, and the reason none follows, when an update renames one. */
async function readControlBlockAddressRename(
	query: Core.Query<Config>,
	params: ControlBlockAddressRenameParams,
): Promise<ControlBlockAddressRenameRead | undefined> {
	const rename = readRename(params)
	if (!rename) return undefined
	const transaction = params.transaction ?? []
	const candidates = await readNamesOnlyAddresses(query, {
		rename,
		written: params.replay ? readWrittenAfterRename({ rename, transaction }) : new Set(),
	})
	if (candidates.length === 0) return undefined

	const { ied, logicalDevice, controlBlocks } = await readHolders(query, { rename })
	const history = params.replay ? transaction : []
	const addresses = await readAddressesOfDevice(query, {
		rename,
		candidates,
		iedName: ied && readName({ record: ied, name: 'name' }),
		controlBlocks,
		logicalDeviceInsts: logicalDevice
			? valuesHeldInTransaction({ operations: history, record: logicalDevice, attribute: 'inst' })
			: new Set(),
		controlBlockNames: new Map(
			controlBlocks.map((controlBlock) => [
				controlBlock.id,
				valuesHeldInTransaction({ operations: history, record: controlBlock, attribute: 'name' }),
			]),
		),
	})
	if (addresses.length === 0) return { rename, addresses }
	const notFollowedReason = await readNotFollowedReason(query, {
		rename,
		transaction,
		ied,
		controlBlocks,
		replay: params.replay === true,
	})
	return notFollowedReason ? { rename, addresses, notFollowedReason } : { rename, addresses }
}

/**
 * The ids of the addresses the transaction wrote after the first update of the renamed element: created after the
 * rename, or changed in the naming attribute by a later rename. The rename left none of them.
 */
function readWrittenAfterRename(params: {
	rename: ControlBlockAddressRename
	transaction: readonly Scl.Operation[]
}): Set<string> {
	const { rename, transaction } = params
	const renamedId = rename.renamed.id
	return new Set([
		...addressesOfMovedConnectedAps({ rename, transaction }),
		...createdAfterRename({ operations: transaction, renamedId, from: 'first' }),
		...changedAfterRename({
			operations: transaction,
			renamedId,
			attributes: rename.addressTargets.map((target) => namingAttributeOf({ target, rename })),
		}),
	])
}

/**
 * The ids of the addresses under a `ConnectedAP` whose IED the transaction changed after the rename: the hook judged
 * them under the IED they were under, the rename left none of them for this one.
 */
function addressesOfMovedConnectedAps(params: {
	rename: ControlBlockAddressRename
	transaction: readonly Scl.Operation[]
}): Set<string> {
	const { rename, transaction } = params
	const { after } = splitAtRename({ operations: transaction, renamedId: rename.renamed.id })
	const addressTags = new Set<string>(rename.addressTargets.map((target) => target.tagName))
	const iedNameBefore = new Map<string, string | undefined>()
	const moved = new Map<string, AnyRawRecord>()
	for (const operation of after) {
		if (operation.status !== 'updated' || operation.newRecord.tagName !== 'ConnectedAP') continue
		const { id } = operation.newRecord
		if (!iedNameBefore.has(id)) {
			iedNameBefore.set(id, readName({ record: operation.oldRecord, name: 'iedName' }))
		}
		moved.set(id, operation.newRecord)
	}
	return new Set(
		[...moved].flatMap(([id, connectedAp]) =>
			readName({ record: connectedAp, name: 'iedName' }) === iedNameBefore.get(id)
				? []
				: connectedAp.children
						.filter((child) => addressTags.has(child.tagName))
						.map((child) => child.id),
		),
	)
}

/** The rename an update is, when it renames a control block or a logical device; else `undefined`. */
function readRename(
	params: ControlBlockAddressRenameParams,
): ControlBlockAddressRename | undefined {
	const { oldRecord, newRecord } = params
	const kind = TUPLE_TARGET_KINDS.get(newRecord.tagName)
	if (kind !== 'cb' && kind !== 'ld') return undefined
	const [identity] = getIdentityFields(newRecord.tagName)
	if (!identity) return undefined
	const oldValue = readName({ record: oldRecord, name: identity })
	const newValue = readName({ record: newRecord, name: identity })
	if (!oldValue || !newValue || oldValue === newValue) return undefined
	const addressTags =
		kind === 'cb'
			? (ADDRESS_TAGS_BY_CONTROL_BLOCK.get(newRecord.tagName) ?? [])
			: [...new Set([...ADDRESS_TAGS_BY_CONTROL_BLOCK.values()].flat())]
	const addressTargets = addressTags.flatMap((tagName) => addressTargetOf({ tagName }))
	return addressTargets.length === 0
		? undefined
		: { kind, renamed: newRecord, oldValue, newValue, addressTargets }
}

/** An address tag with its naming, from the registry; none for a tag that is no address of a control block. */
function addressTargetOf(params: { tagName: string }): AddressTarget[] {
	const { tagName } = params
	const naming = ADDRESS_NAMING_BY_TAG.get(tagName)
	return naming && (tagName === 'GSE' || tagName === 'SMV') ? [{ tagName, naming }] : []
}

/** The attribute of an address that names the renamed element: its control block's name or its logical device's `inst`. */
function namingAttributeOf(params: {
	target: AddressTarget
	rename: ControlBlockAddressRename
}): string {
	const { naming } = params.target
	return params.rename.kind === 'cb' ? naming.controlBlock : naming.lDevice
}

/**
 * The addresses holding the old name in the attribute that names the renamed element, with no uuid of their own, and
 * not written by the transaction after the rename ({@link readWrittenAfterRename}).
 */
async function readNamesOnlyAddresses(
	query: Core.Query<Config>,
	params: { rename: ControlBlockAddressRename; written: ReadonlySet<string> },
): Promise<NamesOnlyAddress[]> {
	const { rename, written } = params
	const lookups = await Promise.all(
		rename.addressTargets.map(function searchTag(target) {
			// dialecte-allow query-in-loop: one search per address tag, the tags of the registry
			return query.findByAttributes({
				tagName: target.tagName,
				// the attribute is named at run time: the filter type is per tag, the registry says which names the element
				attributes: { [namingAttributeOf({ target, rename })]: rename.oldValue } as never,
			})
		}),
	)
	return rename.addressTargets.flatMap(function namesOnlyOfTag(target, index) {
		const attribute = namingAttributeOf({ target, rename })
		return lookups[index].flatMap(function namesOnly(found): NamesOnlyAddress[] {
			const record = toRawRecord(found)
			const hasUuid = readAttribute({
				record,
				name: target.naming.uuid,
				defaults: 'none',
				fullObject: true,
			})
			return hasUuid === undefined && !written.has(record.id) ? [{ target, record, attribute }] : []
		})
	})
}

/**
 * The IED holding the renamed element, its logical device and the control blocks of the LN0 that matter: the renamed
 * control block's kind for a control block rename, those of any address kind for a logical device rename.
 */
async function readHolders(
	query: Core.Query<Config>,
	params: { rename: ControlBlockAddressRename },
): Promise<{
	ied: AnyRawRecord | undefined
	logicalDevice: AnyRawRecord | undefined
	controlBlocks: AnyRawRecord[]
}> {
	const { rename } = params
	const { renamed } = rename
	const ancestors = (await query.findAncestors(renamed as Scl.Ref<Scl.ElementsOf>, {
		stopAtTagName: 'IED',
	})) as AnyRawRecord[]
	const ied = ancestors.find((ancestor) => ancestor.tagName === 'IED')
	const logicalDevice =
		rename.kind === 'ld' ? renamed : ancestors.find((ancestor) => ancestor.tagName === 'LDevice')
	const ln0 =
		rename.kind === 'cb'
			? ancestors.find((ancestor) => ancestor.tagName === 'LN0')
			: await readLn0Of(query, { logicalDevice })
	const controlBlockTags = new Set(
		rename.kind === 'cb' ? [renamed.tagName] : [...ADDRESS_TAGS_BY_CONTROL_BLOCK.keys()],
	)
	const refs = (ln0?.children ?? []).filter((child) => controlBlockTags.has(child.tagName))
	const records = await query.getRecords(refs as Scl.Ref<Scl.ElementsOf>[])
	return {
		ied,
		logicalDevice,
		controlBlocks: records.flatMap((record) =>
			record ? [toRawRecord(record) as AnyRawRecord] : [],
		),
	}
}

/** The LN0 of a logical device, when it holds one. */
async function readLn0Of(
	query: Core.Query<Config>,
	params: { logicalDevice: AnyRawRecord | undefined },
): Promise<AnyRawRecord | undefined> {
	const ref = params.logicalDevice?.children.find((child) => child.tagName === 'LN0')
	const record = ref && (await query.getRecord(ref as Scl.Ref<Scl.ElementsOf>))
	return record ? (toRawRecord(record) as AnyRawRecord) : undefined
}

/**
 * The candidates that name the renamed element: under a `ConnectedAP` naming its IED, and, for a control block, naming
 * its logical device; for a logical device, naming a control block of its LN0 of the address's kind.
 */
async function readAddressesOfDevice(
	query: Core.Query<Config>,
	params: {
		rename: ControlBlockAddressRename
		candidates: readonly NamesOnlyAddress[]
		iedName: string | undefined
		/** The `inst` the renamed element's logical device holds, and, replayed, held over the transaction. */
		logicalDeviceInsts: ReadonlySet<string>
		/** The names each control block of the LN0 holds (by id), and, replayed, held over the transaction. */
		controlBlockNames: ReadonlyMap<string, ReadonlySet<string>>
		controlBlocks: readonly AnyRawRecord[]
	},
): Promise<NamesOnlyAddress[]> {
	const { rename, candidates, iedName, logicalDeviceInsts, controlBlockNames, controlBlocks } =
		params
	if (!iedName) return []
	const parents = await query.getRecords(
		candidates.flatMap(({ record }) =>
			record.parent ? [record.parent] : [],
		) as Scl.Ref<Scl.ElementsOf>[],
	)
	const parentsById = new Map(
		parents.flatMap((parent) => (parent ? [[parent.id, toRawRecord(parent) as AnyRawRecord]] : [])),
	)
	return candidates.filter(function namesTheElement({ target, record }) {
		const parent = record.parent ? parentsById.get(record.parent.id) : undefined
		const { naming } = target
		if (!parent || iedNameOf({ role: naming.ied, record, ancestry: [parent] }) !== iedName) {
			return false
		}
		if (rename.kind === 'cb')
			return logicalDeviceInsts.has(readName({ record, name: naming.lDevice }) ?? '')
		const cbName = readName({ record, name: naming.controlBlock })
		return controlBlocks.some(
			(controlBlock) =>
				ADDRESS_TAGS_BY_CONTROL_BLOCK.get(controlBlock.tagName)?.includes(target.tagName) &&
				cbName !== undefined &&
				controlBlockNames.get(controlBlock.id)?.has(cbName) === true,
		)
	})
}

/**
 * Why the names cannot tell the renamed element from another one: the first of the three ambiguities, if any. Another
 * element counts as holding a name when it holds it now or held it at any point of the transaction.
 */
async function readNotFollowedReason(
	query: Core.Query<Config>,
	params: {
		rename: ControlBlockAddressRename
		transaction: readonly Scl.Operation[]
		ied: AnyRawRecord | undefined
		controlBlocks: readonly AnyRawRecord[]
		/** Replayed by the preview: the IED name is judged as the hook judged it, on what the transaction had done by then. */
		replay: boolean
	},
): Promise<ControlBlockAddressNotFollowedReason | undefined> {
	const { rename, transaction, ied, controlBlocks, replay } = params
	const iedName = ied && readName({ record: ied, name: 'name' })
	if (!ied || !iedName) return undefined
	const { before, after } = splitAtRename({ operations: transaction, renamedId: rename.renamed.id })
	const updatedAfter = new Set(
		replay
			? after.flatMap((operation) =>
					operation.status === 'updated' ? [operation.newRecord.id] : [],
				)
			: [],
	)
	const iedsNamed = (
		await query.findByAttributes({ tagName: 'IED', attributes: { name: iedName } })
	).filter((named) => !updatedAfter.has(named.id))
	const iedsHeld = holdersInTransaction({
		operations: replay ? before : transaction,
		tagName: 'IED',
		attribute: 'name',
		names: [iedName],
	})
	if ([...iedsNamed, ...iedsHeld].some((named) => named.id !== ied.id)) return 'ied-name-shared'
	if (rename.kind === 'cb') {
		const { renamed } = rename
		const held = holdersInTransaction({
			operations: transaction,
			tagName: renamed.tagName,
			attribute: 'name',
			names: [rename.oldValue],
		})
		const nameShared =
			controlBlocks.some(
				(controlBlock) =>
					controlBlock.id !== renamed.id &&
					readName({ record: controlBlock, name: 'name' }) === rename.oldValue,
			) || held.some((other) => other.id !== renamed.id && other.parent?.id === renamed.parent?.id)
		return nameShared ? 'control-block-name-shared' : undefined
	}
	const devicesNamed = await query.findByAttributes({
		tagName: 'LDevice',
		attributes: { inst: rename.oldValue },
	})
	const devicesHeld = holdersInTransaction({
		operations: transaction,
		tagName: 'LDevice',
		attribute: 'inst',
		names: [rename.oldValue],
	})
	const named = devicesNamed.filter((device) => device.id !== rename.renamed.id)
	const held = devicesHeld.filter((device) => device.id !== rename.renamed.id)
	if (named.length === 0 && held.length === 0) return undefined
	const ancestries = await query.findAncestorsOfEach(named as Scl.Ref<Scl.ElementsOf>[], {
		stopAtTagName: 'IED',
	})
	if (ancestries.some((ancestors) => ancestors.some((ancestor) => ancestor.id === ied.id))) {
		return 'logical-device-inst-shared'
	}
	// a device that held the inst may be gone, and its server and access point with it: its IED is read up the records the
	// transaction holds, and from the first one it does not hold up the stored document
	const logged = recordsInTransaction({ operations: transaction })
	const stored: AnyRawRecord['parent'][] = []
	for (const device of held) {
		const top = topOfLoggedChain({ record: device, logged })
		if (top.id === ied.id) return 'logical-device-inst-shared'
		if (top.tagName !== 'IED' && top.parent) stored.push(top.parent)
	}
	if (stored.some((parent) => parent?.id === ied.id)) return 'logical-device-inst-shared'
	const storedAncestries = await query.findAncestorsOfEach(stored as Scl.Ref<Scl.ElementsOf>[], {
		stopAtTagName: 'IED',
	})
	const sharedWithStored = storedAncestries.some((ancestors) =>
		ancestors.some((ancestor) => ancestor.id === ied.id),
	)
	return sharedWithStored ? 'logical-device-inst-shared' : undefined
}

/** The highest record reached from `record` going up through the transaction's own records. */
function topOfLoggedChain(params: {
	record: AnyRawRecord
	logged: ReadonlyMap<string, AnyRawRecord>
}): AnyRawRecord {
	const { logged } = params
	let current = params.record
	while (current.tagName !== 'IED' && current.parent) {
		const parent = logged.get(current.parent.id)
		if (!parent) break
		current = parent
	}
	return current
}

function readName(params: { record: AnyRawRecord; name: string }): string | undefined {
	return readAttribute({ ...params, defaults: 'none', fullObject: true })?.value
}
