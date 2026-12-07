import { refuseWith } from './commit-refusal'
import { readGuardedIeds } from './fixed-ieds'

import { toRawRecord } from '@dialecte/core/helpers'

import { NAME_ATTRIBUTE } from '@/v2019C1/constants/attribute-names.constants'
import { ACCESS_POINT_TAG, LOGICAL_DEVICE_TAG } from '@/v2019C1/constants/element-tags.constants'
import { SCL_ERRORS } from '@/v2019C1/errors'
import { readAttribute } from '@/v2019C1/helpers'
import { createGuardReads } from '@/v2019C1/hooks/shared/guard-reads'
import { isChildFollower } from '@/v2019C1/hooks/shared/kept-dataflow-writes'
import { recordOfOperation } from '@/v2019C1/hooks/shared/operation-record'
import {
	isInReceivedSectionTags,
	readReceivedBefore,
	readReceivedSections,
} from '@/v2019C1/hooks/shared/received-ied-sections'
import {
	ADDRESS_CB_NAME_ATTRIBUTE,
	ADDRESS_LD_INST_ATTRIBUTE,
	CONNECTED_AP_IED_NAME_ATTRIBUTE,
	CONNECTED_AP_NAME_ATTRIBUTE,
	CONNECTED_AP_UUID_ATTRIBUTE,
	CONTROL_BLOCK_OF_ADDRESS,
	ELEMENT_UUID_ATTRIBUTE,
	LOGICAL_DEVICE_INST_ATTRIBUTE,
	SERVER_AT_AP_NAME_ATTRIBUTE,
	SERVER_AT_TAG,
} from '@/v2019C1/hooks/shared/received-ied-sections.constants'

import type {
	CommitRefusal,
	CommitRefusalElement,
	CommitStepName,
	CommitStepParams,
	CommitStepResult,
} from './commit-plan.types'
import type { FixedKeptWrite } from './fixed-ieds.types'
import type {
	AddressAdded,
	AddressNaming,
	ReceivedForCommit,
	SectionWritesJudged,
	WrittenRecord,
} from './received-ied-sections.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { IedContents, RawRecord } from '@/v2019C1/hooks/shared/dataflow-writes.types'
import type { FixedIed, FixedIeds } from '@/v2019C1/hooks/shared/fixed-ied-writes.types'
import type { GuardReads } from '@/v2019C1/hooks/shared/guard-reads.types'
import type { ReceivedSection } from '@/v2019C1/hooks/shared/received-ied-sections.types'
import type * as Core from '@dialecte/core'

/**
 * The step before the last: the LN links and the addresses of an IED received from another project with the `fix` or
 * `dataflow` engineering right are that project's ({@link readReceivedSections}: an LNode bound to it, a ConnectedAP
 * naming it, and what each holds). A write of the transaction there refuses the commit (`LNODE_BINDING_FIXED` /
 * `RECEIVED_IED_ADDRESS_WRITTEN`, the first in log order; in collect mode each record once, listed), but the GSE or SMV
 * of a received dataflow IED's control block with no address yet, created with what it holds under the ConnectedAP of
 * the access point serving it ({@link readAddressesAdded}). A write an earlier step staged there is taken back
 * (`withdrawn`) and listed in `fixedKept` with its step (an LNode release taken back leaves `released`). An IED
 * received before the transaction is guarded while it keeps its right after it; one the transaction deletes whole or takes out of the right is not. Reads: nothing unless
 * a record written carries a tag of an LNode or a ConnectedAP; then the guard's rights, and the reads of
 * {@link readReceivedSections}.
 */
export async function receivedIedSections({ plan }: CommitStepParams): Promise<CommitStepResult> {
	const { operations, query, staged, collect } = plan
	const written: WrittenRecord[] = [
		...operations.map((operation) => ({ operation, step: undefined })),
		...[...staged].flatMap(([step, stepOperations]) =>
			stepOperations.map((operation) => ({ operation, step })),
		),
	]
	const records = written.map(({ operation }) => recordOfOperation({ operation }))
	if (!records.some(isInReceivedSectionTags)) return { operations: [] }
	const guard = plan.guard ?? createGuardReads(query, { transaction: operations })
	const { received, dataflow } = await readReceivedForCommit({ guard, operations })
	if (received.size === 0) return { operations: [] }
	const batch = written.map(({ operation }) => operation)
	const sections = await readReceivedSections({ guard, records, operations: batch, received })
	if (sections.size === 0) return { operations: [] }
	const held = heldRecordsOf({ operations: batch })
	const firstStatusOf = firstStatusesOf({ operations: batch })
	const added = await readAddressesAdded(query, {
		guard,
		sections,
		dataflow,
		held,
		firstStatusOf,
	})
	const judged = judgeSectionWrites({ written, sections, added, held, firstStatusOf, collect })
	const { refusals, fixedKept, withdrawn } = judged
	// an LNode release taken back is no release: the preview does not list it
	const unreleased = withdrawn.get('releasedLNodes') ?? new Set<string>()
	const released = plan.state.released?.filter((binding) => !unreleased.has(binding.element.id))
	return {
		operations: [],
		state: {
			fixedKept: [...(plan.state.fixedKept ?? []), ...fixedKept],
			...(released ? { released } : {}),
		},
		refusals,
		withdrawn,
	}
}

/**
 * Each write in a received IED's LN link or address judged in log order, the transaction's then each step's: a GSE or
 * SMV the project may add is written; a step's write is taken back and listed; the transaction's is refused, named once
 * ({@link namedRecordOf}), thrown at the first unless `collect`. A children list following its child's write is the
 * child's.
 */
function judgeSectionWrites(params: {
	written: readonly WrittenRecord[]
	sections: ReadonlyMap<string, ReceivedSection>
	added: AddressAdded
	held: ReadonlyMap<string, Scl.RawRecord<Scl.ElementsOf>>
	firstStatusOf: ReadonlyMap<string, Scl.Operation['status']>
	collect: boolean
}): SectionWritesJudged {
	const { written, sections, added, held, firstStatusOf, collect } = params
	const refusals: CommitRefusal[] = []
	const refusedIds = new Set<string>()
	const fixedKept = new Map<string, FixedKeptWrite>()
	const withdrawn = new Map<CommitStepName, Set<string>>()
	for (const { operation, step } of written) {
		const record = recordOfOperation({ operation })
		const section = sections.get(record.id)
		if (!section || added.records.has(record.id)) continue
		if (step) {
			const key = `${step}|${record.id}`
			if (!fixedKept.has(key))
				fixedKept.set(key, {
					ied: section.ied,
					record: { tagName: record.tagName, id: record.id },
					status: operation.status,
					step,
				})
			withdrawn.set(step, (withdrawn.get(step) ?? new Set()).add(record.id))
			continue
		}
		if (isChildFollower({ operation })) continue
		const named = namedRecordOf({ record, section, held, firstStatusOf })
		if (refusedIds.has(named.id)) continue
		refusedIds.add(named.id)
		const refusal = sectionRefusal({
			section,
			record: { tagName: named.tagName, id: named.id },
			status: firstStatusOf.get(named.id) ?? operation.status,
		})
		if (!collect) refuseWith({ refusal })
		refusals.push(refusal)
	}
	return { refusals, fixedKept: [...fixedKept.values()], withdrawn }
}

/**
 * The IEDs whose LN links and addresses this commit guards: those a commit guards ({@link readGuardedIeds}: the right
 * held before and after the transaction, the IED neither created nor deleted by it) that are received from another
 * project as the transaction found them ({@link readReceivedBefore}); and among them those with the `dataflow` right.
 */
async function readReceivedForCommit(params: {
	guard: GuardReads
	operations: ReadonlyArray<Scl.Operation>
}): Promise<ReceivedForCommit> {
	const { guard, operations } = params
	const { fix, dataflow } = await readGuardedIeds({ guard, operations })
	if (fix.size === 0 && dataflow.size === 0) return { received: new Map(), dataflow }
	const receivedFix = await readReceivedBefore({ guard, fix })
	// a received dataflow IED the commit guards is received by its definition
	return { received: new Map([...receivedFix, ...dataflow]), dataflow }
}

/** The last record of each id the operations hold: a deleted record's old one, else its new one. */
function heldRecordsOf(params: {
	operations: readonly Scl.Operation[]
}): Map<string, Scl.RawRecord<Scl.ElementsOf>> {
	const held = new Map<string, Scl.RawRecord<Scl.ElementsOf>>()
	for (const operation of params.operations) {
		const record = recordOfOperation({ operation })
		held.set(record.id, record)
	}
	return held
}

/** What the first operation on each record did: `created` for a record the batch brings. */
function firstStatusesOf(params: {
	operations: readonly Scl.Operation[]
}): Map<string, Scl.Operation['status']> {
	const statuses = new Map<string, Scl.Operation['status']>()
	for (const operation of params.operations) {
		const { id } = recordOfOperation({ operation })
		if (!statuses.has(id)) statuses.set(id, operation.status)
	}
	return statuses
}

/**
 * The record a refusal names for a write: the record itself, or, when it was created or deleted with the records
 * above it, the topmost of those within its LNode or ConnectedAP, so a subtree created or deleted is named once.
 */
function namedRecordOf(params: {
	record: Scl.RawRecord<Scl.ElementsOf>
	section: ReceivedSection
	held: ReadonlyMap<string, Scl.RawRecord<Scl.ElementsOf>>
	firstStatusOf: ReadonlyMap<string, Scl.Operation['status']>
}): Scl.RawRecord<Scl.ElementsOf> {
	const { record, section, held, firstStatusOf } = params
	const status = firstStatusOf.get(record.id)
	if (status !== 'created' && status !== 'deleted') return record
	let top = record
	while (top.id !== section.root.id && top.parent && firstStatusOf.get(top.parent.id) === status) {
		const parent = held.get(top.parent.id)
		if (!parent) break
		top = parent
	}
	return top
}

function sectionRefusal(params: {
	section: ReceivedSection
	record: CommitRefusalElement
	status: Scl.Operation['status']
}): CommitRefusal {
	const { section, record, status } = params
	const { ied } = section
	const meta = { ied, record, status }
	const at = `${record.tagName} "${record.id}" (${status})`
	if (section.kind === 'ln-link')
		return {
			key: 'LNODE_BINDING_FIXED',
			code: SCL_ERRORS.LNODE_BINDING_FIXED.code,
			meta,
			detail: `the transaction writes ${at} in an LN link of the IED ${ied.name ?? ied.id}, received from another project: the link is fixed`,
		}
	return {
		key: 'RECEIVED_IED_ADDRESS_WRITTEN',
		code: SCL_ERRORS.RECEIVED_IED_ADDRESS_WRITTEN.code,
		meta,
		detail: `the transaction writes ${at} in the addresses of the IED ${ied.name ?? ied.id}, received from another project`,
	}
}

/**
 * The GSEs and SMVs added under a received dataflow IED's ConnectedAP that the commit writes, with what they hold
 * (`records`): created by the batch, each for a control block of the IED (its `ldInst` and `cbName`, the control
 * block of the address's kind) in the logical device the ConnectedAP's access point serves, no other GSE or SMV of the
 * same kind naming it under any of the IED's ConnectedAPs. Reads: nothing without such a GSE or SMV; else the IED's
 * records (the guard's, shared with the dataflow judge), one lookup of the addresses naming the same control blocks and
 * one read of their ConnectedAPs.
 */
async function readAddressesAdded(
	query: Core.Query<Config>,
	params: {
		guard: GuardReads
		sections: ReadonlyMap<string, ReceivedSection>
		dataflow: FixedIeds
		held: ReadonlyMap<string, Scl.RawRecord<Scl.ElementsOf>>
		firstStatusOf: ReadonlyMap<string, Scl.Operation['status']>
	},
): Promise<AddressAdded> {
	const { guard, sections, dataflow, held, firstStatusOf } = params
	const addressOf = new Map<string, Scl.RawRecord<Scl.ElementsOf>>()
	for (const [id, section] of sections) {
		if (section.kind !== 'address' || !dataflow.has(section.ied.id)) continue
		const address = addressElementOf({ record: held.get(id), section, held })
		if (address && firstStatusOf.get(address.id) === 'created') addressOf.set(id, address)
	}
	const candidates = new Map(
		[...addressOf.values()].map((address) => [address.id, address] as const),
	)
	if (candidates.size === 0) return { records: new Set() }
	const sectionOfAddress = new Map(
		[...addressOf].map(([id, address]) => [address.id, sections.get(id)] as const),
	)
	const others = await readAddressesNaming(query, { addresses: [...candidates.values()] })
	const ieds = new Map(
		[...sectionOfAddress.values()].flatMap((section) =>
			section ? [[section.ied.id, section.ied] as const] : [],
		),
	)
	const contentsRead = await Promise.all(
		// the guard's one read of each received IED, shared with the dataflow judge
		[...ieds.values()].map(async function readContents(ied) {
			const contents = await guard.contentsOf(ied)
			return [ied.id, contents] as const
		}),
	)
	const contentsOf = new Map(contentsRead)
	const allowed = new Set<string>()
	for (const address of candidates.values()) {
		const section = sectionOfAddress.get(address.id)
		const contents = section ? contentsOf.get(section.ied.id) : undefined
		if (!section || !contents) continue
		if (!servesControlBlock({ address, connectedAp: section.root, contents })) continue
		const sameName = others.filter(
			(other) =>
				other.address.id !== address.id &&
				other.address.tagName === address.tagName &&
				sameControlBlock({ one: other.address, other: address }) &&
				isConnectedApOf({ connectedAp: other.connectedAp, ied: section.ied, contents }),
		)
		if (sameName.length === 0) allowed.add(address.id)
	}
	return {
		records: new Set(
			[...addressOf].flatMap(([id, address]) => (allowed.has(address.id) ? [id] : [])),
		),
	}
}

/** The GSE or SMV a record of a ConnectedAP sits in (the record itself included), through the records held. */
function addressElementOf(params: {
	record: Scl.RawRecord<Scl.ElementsOf> | undefined
	section: ReceivedSection
	held: ReadonlyMap<string, Scl.RawRecord<Scl.ElementsOf>>
}): Scl.RawRecord<Scl.ElementsOf> | undefined {
	const { section, held } = params
	let current = params.record
	while (current && current.id !== section.root.id) {
		if (CONTROL_BLOCK_OF_ADDRESS.has(current.tagName)) return current
		current = current.parent ? held.get(current.parent.id) : undefined
	}
	return undefined
}

/**
 * The GSEs and SMVs of the document naming one of the control blocks the addresses given name, as the reader stands,
 * each with its ConnectedAP: one lookup per tag by `cbName`, one read of their parents.
 */
async function readAddressesNaming(
	query: Core.Query<Config>,
	params: { addresses: readonly Scl.RawRecord<Scl.ElementsOf>[] },
): Promise<AddressNaming[]> {
	const namesByTag = new Map<Scl.ElementsOf, Set<string>>()
	for (const address of params.addresses) {
		const name = readAttribute({
			record: address,
			name: ADDRESS_CB_NAME_ATTRIBUTE,
			defaults: 'none',
		})
		namesByTag.set(address.tagName, (namesByTag.get(address.tagName) ?? new Set()).add(name))
	}
	const lookups = await Promise.all(
		[...namesByTag].map(function lookUpTag([tagName, names]) {
			// dialecte-allow query-in-loop: one lookup per address tag (GSE, SMV), whatever the number of addresses
			return query.findByAttributes({
				tagName,
				attributes: { [ADDRESS_CB_NAME_ATTRIBUTE]: [...names] },
			})
		}),
	)
	const found = lookups.flat().map((record) => toRawRecord(record) as Scl.RawRecord<Scl.ElementsOf>)
	const parents = found.flatMap((record) => (record.parent ? [record.parent] : []))
	const connectedAps = parents.length > 0 ? await query.getRecords<Scl.ElementsOf>(parents) : []
	const connectedApById = new Map(
		connectedAps.flatMap((record) =>
			record ? [[record.id, toRawRecord(record) as Scl.RawRecord<Scl.ElementsOf>] as const] : [],
		),
	)
	return found.flatMap(function withConnectedAp(address) {
		const connectedAp = address.parent ? connectedApById.get(address.parent.id) : undefined
		return connectedAp ? [{ address, connectedAp }] : []
	})
}

// dialecte-allow duplicate-read: compares two addresses already read; the others read or classify control blocks
function sameControlBlock(params: {
	one: Scl.RawRecord<Scl.ElementsOf>
	other: Scl.RawRecord<Scl.ElementsOf>
}): boolean {
	const { one, other } = params
	return [ADDRESS_LD_INST_ATTRIBUTE, ADDRESS_CB_NAME_ATTRIBUTE].every(
		(name) =>
			readAttribute({ record: one, name, defaults: 'none' }) ===
			readAttribute({ record: other, name, defaults: 'none' }),
	)
}

/** Whether a ConnectedAP names the IED: by its `iedName`, or by its `apUuid` naming one of the IED's access points. */
// dialecte-allow duplicate-read: checks against the IED's contents the guard read; the resolver reads the store per ConnectedAP
function isConnectedApOf(params: {
	connectedAp: Scl.RawRecord<Scl.ElementsOf>
	ied: FixedIed
	contents: IedContents
}): boolean {
	const { connectedAp, ied, contents } = params
	const iedName = readAttribute({
		record: connectedAp,
		name: CONNECTED_AP_IED_NAME_ATTRIBUTE,
		defaults: 'none',
	})
	if (iedName && iedName === ied.name) return true
	const apUuid = readAttribute({
		record: connectedAp,
		name: CONNECTED_AP_UUID_ATTRIBUTE,
		defaults: 'none',
	})
	if (!apUuid) return false
	return (contents.byTag.get(ACCESS_POINT_TAG) ?? []).some(
		(accessPoint) =>
			readAttribute({ record: accessPoint, name: ELEMENT_UUID_ATTRIBUTE, defaults: 'none' }) ===
			apUuid,
	)
}

/**
 * Whether the IED holds the control block a GSE or SMV names (its `ldInst` and `cbName`, of the address's kind) in a
 * logical device served at the access point the ConnectedAP names by `apName`: the server's own access point, or one
 * whose `ServerAt` names it ({@link accessPointNamesReaching}).
 */
// dialecte-allow duplicate-read: walks the IED's contents the guard read; the others resolve references through the store
function servesControlBlock(params: {
	address: Scl.RawRecord<Scl.ElementsOf>
	connectedAp: Scl.RawRecord<Scl.ElementsOf>
	contents: IedContents
}): boolean {
	const { address, connectedAp, contents } = params
	const controlBlockTag = CONTROL_BLOCK_OF_ADDRESS.get(address.tagName)
	if (!controlBlockTag) return false
	const ldInst = readAttribute({
		record: address,
		name: ADDRESS_LD_INST_ATTRIBUTE,
		defaults: 'none',
	})
	const cbName = readAttribute({
		record: address,
		name: ADDRESS_CB_NAME_ATTRIBUTE,
		defaults: 'none',
	})
	const apName = readAttribute({
		record: connectedAp,
		name: CONNECTED_AP_NAME_ATTRIBUTE,
		defaults: 'none',
	})
	return (contents.byTag.get(controlBlockTag) ?? []).some(function isNamed(controlBlock) {
		if (readAttribute({ record: controlBlock, name: NAME_ATTRIBUTE, defaults: 'none' }) !== cbName)
			return false
		const logicalDevice = ancestorOf({
			record: controlBlock,
			tagName: LOGICAL_DEVICE_TAG,
			contents,
		})
		const accessPoint = ancestorOf({ record: controlBlock, tagName: ACCESS_POINT_TAG, contents })
		return (
			!!logicalDevice &&
			!!accessPoint &&
			readAttribute({
				record: logicalDevice,
				name: LOGICAL_DEVICE_INST_ATTRIBUTE,
				defaults: 'none',
			}) === ldInst &&
			accessPointNamesReaching({ accessPoint, contents }).has(apName)
		)
	})
}

/**
 * The names of the access points reaching a server's access point: its own, and each of the IED's access points whose
 * `ServerAt` names it (another access point to the same server, its control blocks served there too).
 */
// dialecte-allow duplicate-read: reads the IED's contents the guard read; the closure's servingAccessPoints walks its own index
function accessPointNamesReaching(params: {
	accessPoint: RawRecord
	contents: IedContents
}): Set<string> {
	const { accessPoint, contents } = params
	const name = readAttribute({ record: accessPoint, name: NAME_ATTRIBUTE, defaults: 'none' })
	const names = new Set([name])
	for (const serverAt of contents.byTag.get(SERVER_AT_TAG) ?? []) {
		if (
			readAttribute({ record: serverAt, name: SERVER_AT_AP_NAME_ATTRIBUTE, defaults: 'none' }) !==
			name
		)
			continue
		const reaching = serverAt.parent ? contents.byId.get(serverAt.parent.id) : undefined
		if (reaching?.tagName === ACCESS_POINT_TAG)
			names.add(readAttribute({ record: reaching, name: NAME_ATTRIBUTE, defaults: 'none' }))
	}
	return names
}

/** The nearest ancestor of a tag of a record of the IED, walked up through the IED's records. */
function ancestorOf(params: {
	record: RawRecord
	tagName: string
	contents: IedContents
}): RawRecord | undefined {
	const { tagName, contents } = params
	let current = params.record.parent ? contents.byId.get(params.record.parent.id) : undefined
	while (current && current.tagName !== tagName) {
		current = current.parent ? contents.byId.get(current.parent.id) : undefined
	}
	return current
}
