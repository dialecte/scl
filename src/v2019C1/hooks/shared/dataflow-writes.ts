import { allClientsOwn, clientsOfDataSet, registeredIed } from './data-set-clients'
import {
	CAPABILITY_BY_CONTROL_BLOCK,
	CAPABILITY_MAX_ATTRIBUTE,
	CONTROL_BLOCK_DATA_SET_ATTRIBUTE,
	CONTROL_BLOCK_FOLLOWER_ATTRIBUTES,
	CONTROL_BLOCK_REVISION_ATTRIBUTE,
	DATA_SET_CAPABILITY_TAG,
	DATA_SET_MAX_ENTRIES_ATTRIBUTE,
	EXT_REF_SOURCE_ATTRIBUTES,
	EXT_REF_SOURCE_IED_ATTRIBUTE,
	PARAMETER_REVISION_ATTRIBUTE,
	REGISTRATION_ADDRESS_ATTRIBUTES,
} from './dataflow-writes.constants'
import { recordOfOperation } from './operation-record'
import { isOwnProjectIed } from './own-project'
import { changedAttributeNames } from './record-ops'
import { storedAttribute } from './stored-attribute'

import { NAME_ATTRIBUTE, OWNER_ATTRIBUTE } from '@/v2019C1/constants/attribute-names.constants'
import { ACCESS_POINT_TAG, IED_TAG } from '@/v2019C1/constants/element-tags.constants'
import { readValueTypes } from '@/v2019C1/extensions/data-model/query/read-value-types'
import {
	CLIENTS_CONTAINER_TAG,
	DEFAULT_MAX_CLIENTS,
	IED_NAME_PARENTS,
} from '@/v2019C1/extensions/dataflow/constants/subscribe.constants'
import {
	SUPERVISION_KINDS,
	SUPERVISION_LN_TAG,
	SUPERVISION_REFERENCE_ATTRIBUTE,
} from '@/v2019C1/extensions/dataflow/constants/supervision.constants'
import {
	dataSetModifiability,
	serviceOf,
} from '@/v2019C1/extensions/dataflow/query/data-cleanup-capability'
import { extRefsByControlBlockOf } from '@/v2019C1/extensions/dataflow/query/ext-refs-by-control-block'
import { iedSectionSnapshotsOf } from '@/v2019C1/extensions/dataflow/query/ied-section'
import { maxClientsOf } from '@/v2019C1/extensions/dataflow/query/max-clients-of'
import { readTypeAttributeValues } from '@/v2019C1/extensions/dataflow/query/read-type-attribute-values'
import { referenceFormsOf } from '@/v2019C1/extensions/dataflow/query/supervisions'
import { raisedRevision } from '@/v2019C1/extensions/lifecycle/engine/revision-raises'
import { REVISION_TAGS } from '@/v2019C1/extensions/lifecycle/engine/revision-raises.constants'

import type { DataSetClientsView } from './data-set-clients.types'
import type {
	DataflowWriteJudge,
	EntriesMoved,
	DataflowWriteVerdict,
	IedContents,
	JudgeReads,
	RawRecord,
	RuledCapability,
	ValuePlace,
} from './dataflow-writes.types'
import type { FixedIed } from './fixed-ied-writes.types'
import type { GuardReads } from './guard-reads.types'
import type { Scl } from '@/v2019C1/config'
import type { ValueTypes } from '@/v2019C1/extensions/data-model/query/read-value-types.types'

/**
 * The judge of the writes inside IEDs received from another project with the `dataflow` right: the importing
 * project's dataflow actions are allowed, every other write is refused with its reason.
 * - A subscriber (`IEDName`) or client (`ClientLN`) of the project registered in a control block the document held,
 *   a client within its `RptEnabled` max; such a registration removed, or renamed from one IED of the project to
 *   another. An `RptEnabled` created is no free instance: refused, whatever it holds.
 * - Data sets and control blocks added within the Services (`max`; the access point's Services first, counting that
 *   access point's records), with whatever they hold; entries added within `maxAttributes`.
 * - A data set's entries removed or reordered, or the data set removed when no control block sends it, only when
 *   every client of the data set belongs to the project and the data set may change (`ConfDataSet` `modify`, and no
 *   more entries before the batch than its `maxAttributes`).
 * - The revision of a control block raised alone (never lowered) when the batch changed its data set.
 * - Inputs from IEDs of the project added; an input's source cleared, or set or changed from one IED of the project
 *   to another (no other attribute); an input removed.
 * - The control block reference (`setSrcRef`) of a supervision (`LGOS`, `LSVS`) cleared or removed whatever it named,
 *   or set, each value before and after empty or naming a control block of an IED of the project; with it, the name
 *   plate's `paramRev` raised on that logical node and on its logical device's LN0.
 * Everything the operations of the batch create or delete together is judged at its top record. One judge serves a
 * whole commit: the reads over the document are the guard's, made once ({@link GuardReads}); what a batch changes is
 * worked out once per batch, in memory.
 */
export function createDataflowWriteJudge(guard: GuardReads): DataflowWriteJudge {
	const byBatch = new WeakMap<readonly Scl.Operation[], JudgeReads>()
	return async function judgeDataflowWrite({ operation, ied, batch }) {
		let reads = byBatch.get(batch)
		if (!reads) {
			reads = createJudgeReads({ guard, batch })
			byBatch.set(batch, reads)
		}
		if (operation.status === 'created')
			return judgeCreated({ reads, record: operation.newRecord, ied })
		if (operation.status === 'deleted')
			return judgeDeleted({ reads, record: operation.oldRecord, ied })
		return judgeUpdated({
			reads,
			oldRecord: operation.oldRecord,
			newRecord: operation.newRecord,
			ied,
		})
	}
}

/** What the judge reads for one batch, worked out once ({@link JudgeReads}). */
function createJudgeReads(params: {
	guard: GuardReads
	batch: readonly Scl.Operation[]
}): JudgeReads {
	const { guard, batch } = params
	const created = new Map<string, RawRecord>()
	const deleted = new Map<string, RawRecord>()
	for (const operation of batch) {
		if (operation.status === 'created') created.set(operation.newRecord.id, operation.newRecord)
		if (operation.status === 'deleted') deleted.set(operation.oldRecord.id, operation.oldRecord)
	}
	const dataSetVerdicts = new Map<string, Promise<DataflowWriteVerdict>>()
	const entryCounts = new Map<string, number>()
	let entriesMoved: EntriesMoved | undefined
	let ownNames: Promise<ReadonlySet<string>> | undefined
	let clientViews: Promise<readonly DataSetClientsView[]> | undefined
	let valueTypes: Promise<ValueTypes> | undefined
	const reads: JudgeReads = {
		guard,
		batch,
		created,
		deleted,
		changedDataSets: changedDataSetIds({ operations: batch }),
		entriesBefore: function entriesBefore({ dataSet }) {
			// one count per data set and batch, over one index of the entries the transaction and the batch moved
			const known = entryCounts.get(dataSet.id)
			if (known !== undefined) return known
			entriesMoved ??= entriesMovedOf({ operations: [guard.transaction(), batch] })
			const count = countEntriesBefore({ dataSet, moved: entriesMoved })
			entryCounts.set(dataSet.id, count)
			return count
		},
		sentBefore: dataSetsSentBefore({ operations: batch }),
		clientViews: function readClientViews() {
			clientViews ??= readDataSetClientViews({ guard, batch })
			return clientViews
		},
		dataSetVerdict: function dataSetVerdict({ dataSet, ied }) {
			// one verdict per data set and batch: its entries removed one by one read its clients once
			const known = dataSetVerdicts.get(dataSet.id)
			if (known) return known
			const verdict = judgeDataSetClients({ reads, dataSet, ied })
			dataSetVerdicts.set(dataSet.id, verdict)
			return verdict
		},
		ownNames: function readOwnNames() {
			ownNames ??= readOwnNamesBeforeAndAfter({ guard, batch })
			return ownNames
		},
		valueTypes: function readTypes() {
			valueTypes ??= readValueTypes(guard.query)
			return valueTypes
		},
	}
	return reads
}

/**
 * The names of the project's IEDs before and after the batch: an IED the batch leaves as it is counts as read; one it
 * writes counts by its last state, with its former name while it stays the project's (a registration or an input
 * renamed with it still names the project) or when the batch deletes it. An IED the batch gives to another project
 * no longer counts, under either name.
 */
async function readOwnNamesBeforeAndAfter(params: {
	guard: GuardReads
	batch: readonly Scl.Operation[]
}): Promise<ReadonlySet<string>> {
	const { guard, batch } = params
	const projectId = await guard.projectId()
	const first = new Map<string, Scl.Operation>()
	const last = new Map<string, Scl.Operation>()
	for (const operation of batch) {
		const record = recordOfOperation({ operation })
		if (record.tagName !== IED_TAG) continue
		if (!first.has(record.id)) first.set(record.id, operation)
		last.set(record.id, operation)
	}
	const names = new Set<string>()
	const ieds = await guard.ieds()
	for (const ied of ieds) {
		if (last.has(ied.id) || !isOwnProjectIed({ ied, projectId })) continue
		const name = storedAttribute({ record: ied, name: NAME_ATTRIBUTE })
		if (name !== undefined) names.add(name)
	}
	for (const [id, lastOperation] of last) {
		const firstOperation = first.get(id)
		const before = firstOperation?.status === 'created' ? undefined : firstOperation?.oldRecord
		const after = lastOperation.status === 'deleted' ? undefined : lastOperation.newRecord
		const ownBefore = before !== undefined && isOwnProjectIed({ ied: before, projectId })
		const ownAfter = after !== undefined && isOwnProjectIed({ ied: after, projectId })
		const kept = [
			...(ownAfter ? [after] : []),
			...(ownBefore && (ownAfter || after === undefined) ? [before] : []),
		]
		for (const ied of kept) {
			const name = storedAttribute({ record: ied, name: NAME_ATTRIBUTE })
			if (name !== undefined) names.add(name)
		}
	}
	return names
}

/**
 * The IED section before and after the batch, from the guard's one read, with the ExtRefs naming each control block:
 * a data set's clients are those of either.
 */
async function readDataSetClientViews(params: {
	guard: GuardReads
	batch: readonly Scl.Operation[]
}): Promise<readonly DataSetClientsView[]> {
	const { guard, batch } = params
	const current = await guard.iedSection()
	const { before, after } = iedSectionSnapshotsOf({ current, operations: batch })
	return [before, after].map((iedSection) => ({
		iedSection,
		extRefsByControlBlock: extRefsByControlBlockOf({ iedSection }),
	}))
}

async function judgeCreated(params: {
	reads: JudgeReads
	record: RawRecord
	ied: FixedIed
}): Promise<DataflowWriteVerdict> {
	const { reads, record, ied } = params
	const parentCreated = record.parent !== null && reads.created.has(record.parent.id)
	switch (record.tagName) {
		case 'IEDName':
		case 'ClientLN':
			return judgeRegistrationCreated({ reads, record, ied, parentCreated })
		case 'ExtRef':
			return judgeSource({
				reads,
				source: storedAttribute({ record, name: EXT_REF_SOURCE_IED_ATTRIBUTE }),
			})
		case 'FCDA':
			return judgeEntryCreated({ reads, record, ied })
		case 'DataSet': {
			const contents = await reads.guard.contentsOf(ied)
			const { capability, scope } = await capabilityOf({
				reads,
				record,
				ied,
				tagName: DATA_SET_CAPABILITY_TAG,
			})
			const dataSets = recordsIn({ contents, reads, tagName: 'DataSet', scope })
			return withinCount({ count: dataSets.length, capability })
		}
		case 'Inputs':
			return 'allowed'
		case 'DOI':
		case 'DAI':
			return judgeInstanceCreated({ reads, record, ied })
		case 'Val': {
			// under a data attribute the batch creates, a value is held to what its place allows, else it follows its parent
			const contents = await reads.guard.contentsOf(ied)
			const place = valuePlaceOf({ contents, reads, value: record })
			if (parentCreated && !place) break
			return judgeValueWritten({ reads, record, ied, before: undefined, after: record.value })
		}
	}
	if (CAPABILITY_BY_CONTROL_BLOCK.has(record.tagName))
		return judgeControlBlockCreated({ reads, record, ied })
	// whatever a data set or control block added with it holds; under a data object or attribute instance, only what is judged
	if (!parentCreated) return 'not-a-dataflow-action'
	const parent = reads.created.get(record.parent?.id ?? '')
	return parent?.tagName === 'DOI' || parent?.tagName === 'DAI'
		? 'not-a-dataflow-action'
		: 'allowed'
}

async function judgeDeleted(params: {
	reads: JudgeReads
	record: RawRecord
	ied: FixedIed
}): Promise<DataflowWriteVerdict> {
	const { reads, record, ied } = params
	// a record the batch adds then removes, or one removed with its parent, follows that parent
	if (reads.created.has(record.id)) return 'allowed'
	if (record.parent && reads.deleted.has(record.parent.id)) return 'allowed'
	switch (record.tagName) {
		case 'IEDName':
		case 'ClientLN':
			return (await isOwnName({ reads, name: registeredIed({ record }) }))
				? 'allowed'
				: 'not-a-dataflow-action'
		case 'ExtRef':
			return 'allowed'
		case 'Inputs':
			return record.children.every((child) => reads.deleted.has(child.id))
				? 'allowed'
				: 'not-a-dataflow-action'
		case 'FCDA': {
			const dataSet = record.parent
				? (await reads.guard.contentsOf(ied)).byId.get(record.parent.id)
				: undefined
			return dataSet ? judgeDataSetChanged({ reads, dataSet, ied }) : 'not-a-dataflow-action'
		}
		case 'DataSet': {
			const contents = await reads.guard.contentsOf(ied)
			const senders = controlBlocksSending({ reads, contents, dataSet: record })
			if (senders.length > 0) return 'not-a-dataflow-action'
			return judgeDataSetChanged({ reads, dataSet: record, ied })
		}
		case 'Val':
			return judgeValueWritten({ reads, record, ied, before: record.value, after: undefined })
	}
	return 'not-a-dataflow-action'
}

async function judgeUpdated(params: {
	reads: JudgeReads
	oldRecord: RawRecord
	newRecord: RawRecord
	ied: FixedIed
}): Promise<DataflowWriteVerdict> {
	const { reads, oldRecord, newRecord, ied } = params
	if (reads.created.has(newRecord.id)) return 'allowed'
	const changed = new Set(changedAttributeNames({ oldRecord, newRecord }))
	const sameParent = oldRecord.parent?.id === newRecord.parent?.id
	const sameChildren = sameChildIds({ oldRecord, newRecord })
	switch (newRecord.tagName) {
		case 'ExtRef': {
			if (!sameParent || [...changed].some((name) => !EXT_REF_SOURCE_ATTRIBUTES.has(name)))
				return 'not-a-dataflow-action'
			// cleared, an input goes back to its template, whatever it read; rebound, from a source of the project (or
			// none) to one of the project
			const source = storedAttribute({ record: newRecord, name: EXT_REF_SOURCE_IED_ATTRIBUTE })
			if (source === undefined) return 'allowed'
			const formerSource = storedAttribute({
				record: oldRecord,
				name: EXT_REF_SOURCE_IED_ATTRIBUTE,
			})
			const former =
				formerSource === undefined ? 'allowed' : await judgeSource({ reads, source: formerSource })
			return former === 'allowed' ? judgeSource({ reads, source }) : former
		}
		case 'IEDName':
		case 'ClientLN': {
			const onlyAddress = [...changed].every((name) => REGISTRATION_ADDRESS_ATTRIBUTES.has(name))
			if (!sameParent || !onlyAddress) return 'not-a-dataflow-action'
			// a registration renamed: from an IED of the project to an IED of the project
			const formerOwn = await isOwnName({ reads, name: registeredIed({ record: oldRecord }) })
			const own = await isOwnName({ reads, name: registeredIed({ record: newRecord }) })
			return formerOwn && own ? 'allowed' : 'not-a-dataflow-action'
		}
		case 'IED':
			// the received IED itself: its owner never changes here, the rest is no dataflow action
			return changed.has(OWNER_ATTRIBUTE) ? 'owner-changed' : 'not-a-dataflow-action'
		case 'Val':
			if (!sameParent || changed.size > 0) return 'not-a-dataflow-action'
			return judgeValueWritten({
				reads,
				record: newRecord,
				ied,
				before: oldRecord.value,
				after: newRecord.value,
			})
		case 'DataSet':
			// the same entries in another order
			if (changed.size > 0 || !sameParent || oldRecord.value !== newRecord.value || !sameChildren)
				return 'not-a-dataflow-action'
			return judgeDataSetChanged({ reads, dataSet: newRecord, ied })
	}
	if (CAPABILITY_BY_CONTROL_BLOCK.has(newRecord.tagName)) {
		if (!sameParent || !sameChildren) return 'not-a-dataflow-action'
		// the data set it sent removed by the transaction: the block follows that removal, judged on its own
		if (
			changed.has(CONTROL_BLOCK_DATA_SET_ATTRIBUTE) &&
			[...changed].every((name) => CONTROL_BLOCK_FOLLOWER_ATTRIBUTES.has(name)) &&
			sendsDeletedDataSet({ reads, controlBlock: oldRecord })
		)
			return 'allowed'
		const onlyRevision = changed.size === 1 && changed.has(CONTROL_BLOCK_REVISION_ATTRIBUTE)
		if (!onlyRevision || !revisionRaised({ oldRecord, newRecord })) return 'not-a-dataflow-action'
		const contents = await reads.guard.contentsOf(ied)
		const dataSet = dataSetSentBy({ contents, controlBlock: newRecord })
		return dataSet && reads.changedDataSets.has(dataSet.id) ? 'allowed' : 'not-a-dataflow-action'
	}
	return 'not-a-dataflow-action'
}

/** A subscriber or client registered: one of the project's IEDs, in a free instance of a control block. */
async function judgeRegistrationCreated(params: {
	reads: JudgeReads
	record: RawRecord
	ied: FixedIed
	parentCreated: boolean
}): Promise<DataflowWriteVerdict> {
	const { reads, record, ied, parentCreated } = params
	if (!(await isOwnName({ reads, name: registeredIed({ record }) }))) return 'not-a-dataflow-action'
	// a registration in a control block added with it
	if (parentCreated) return 'allowed'
	if (!record.parent) return 'not-a-dataflow-action'
	const contents = await reads.guard.contentsOf(ied)
	const parent = contents.byId.get(record.parent.id)
	if (!parent) return 'not-a-dataflow-action'
	const siblings = parent.children.filter(
		(child) => child.tagName === record.tagName && child.id !== record.id,
	)
	if (record.tagName === 'IEDName') {
		if (!IED_NAME_PARENTS.has(parent.tagName)) return 'not-a-dataflow-action'
		const names = siblings.map((child) => contents.byId.get(child.id)?.value)
		return names.includes(record.value) ? 'not-a-dataflow-action' : 'allowed'
	}
	if (parent.tagName !== CLIENTS_CONTAINER_TAG) return 'not-a-dataflow-action'
	return siblings.length + 1 <= maxClientsOf({ record: parent }) ? 'allowed' : 'over-capability'
}

/** An entry added: its data set may change and stays within `maxAttributes`. */
async function judgeEntryCreated(params: {
	reads: JudgeReads
	record: RawRecord
	ied: FixedIed
}): Promise<DataflowWriteVerdict> {
	const { reads, record, ied } = params
	const contents = await reads.guard.contentsOf(ied)
	const dataSet = record.parent ? contents.byId.get(record.parent.id) : undefined
	if (!dataSet) return 'not-a-dataflow-action'
	const { capability } = await capabilityOf({
		reads,
		record: dataSet,
		ied,
		tagName: DATA_SET_CAPABILITY_TAG,
	})
	if (
		!reads.created.has(dataSet.id) &&
		!(await mayChangeDataSet({ reads, dataSet, ied, capability }))
	)
		return 'over-capability'
	const maxEntries = capability
		? storedAttribute({ record: capability, name: DATA_SET_MAX_ENTRIES_ATTRIBUTE })
		: undefined
	const entries = dataSet.children.filter((child) => child.tagName === 'FCDA').length
	return maxEntries === undefined || entries <= Number(maxEntries) ? 'allowed' : 'over-capability'
}

/** A control block added within its Services element's `max`: report control blocks count their instances. */
async function judgeControlBlockCreated(params: {
	reads: JudgeReads
	record: RawRecord
	ied: FixedIed
}): Promise<DataflowWriteVerdict> {
	const { reads, record, ied } = params
	const tagName = CAPABILITY_BY_CONTROL_BLOCK.get(record.tagName)
	if (!tagName) return 'not-a-dataflow-action'
	const contents = await reads.guard.contentsOf(ied)
	const { capability, scope } = await capabilityOf({ reads, record, ied, tagName })
	const blocks = recordsIn({ contents, reads, tagName: record.tagName, scope })
	const count =
		record.tagName === 'ReportControl'
			? blocks.reduce((sum, block) => sum + reportInstancesOf({ contents, block }), 0)
			: blocks.length
	return withinCount({ count, capability })
}

/** A data set changed (an entry removed, the entries reordered, the data set removed): judged once per judge. */
function judgeDataSetChanged(params: {
	reads: JudgeReads
	dataSet: RawRecord
	ied: FixedIed
}): Promise<DataflowWriteVerdict> {
	const { reads, dataSet, ied } = params
	return reads.dataSetVerdict({ dataSet, ied })
}

/** A data set's change: it may change, and every IED receiving it belongs to the project. */
async function judgeDataSetClients(params: {
	reads: JudgeReads
	dataSet: RawRecord
	ied: FixedIed
}): Promise<DataflowWriteVerdict> {
	const { reads, dataSet, ied } = params
	if (reads.created.has(dataSet.id)) return 'allowed'
	const { capability } = await capabilityOf({
		reads,
		record: dataSet,
		ied,
		tagName: DATA_SET_CAPABILITY_TAG,
	})
	if (!(await mayChangeDataSet({ reads, dataSet, ied, capability }))) return 'over-capability'
	const contents = await reads.guard.contentsOf(ied)
	const views = await reads.clientViews()
	const logControls = contents.byTag.get('LogControl') ?? []
	const clients = clientsOfDataSet({ dataSet, views, logControls })
	const ownNames = await reads.ownNames()
	return allClientsOwn({ clients, ownNames }) ? 'allowed' : 'data-set-client-of-other-project'
}

/**
 * A `Val` written: the control block reference of a supervision cleared (or removed) whatever it named, or set with
 * each value before and after empty or naming a control block of an IED of the project; a name plate's `paramRev`
 * raised on a logical node whose supervision the batch writes, or on its logical device's LN0. Any other value is no
 * dataflow action.
 */
async function judgeValueWritten(params: {
	reads: JudgeReads
	record: RawRecord
	ied: FixedIed
	before: string | undefined
	after: string | undefined
}): Promise<DataflowWriteVerdict> {
	const { reads, record, ied, before, after } = params
	const contents = await reads.guard.contentsOf(ied)
	const place = valuePlaceOf({ contents, reads, value: record })
	if (place?.kind === 'supervision') {
		// cleared, a supervision names nothing, whatever it named: as an input's source cleared
		if (!after) return 'allowed'
		for (const value of [before, after]) {
			if (value && !(await namesOwnControlBlock({ reads, value, ied })))
				return 'source-of-other-project'
		}
		return 'allowed'
	}
	if (place?.kind !== 'revision' || after === undefined) return 'not-a-dataflow-action'
	if (!(await revisionAllowed({ reads, place, before, after }))) return 'not-a-dataflow-action'
	return supervisionWrittenUnder({ contents, reads, node: place.ln })
		? 'allowed'
		: 'not-a-dataflow-action'
}

/**
 * Whether a name plate's `paramRev` may take the value: raised over the instance's value; or, with no instance value
 * before, the value its type gives raised by the update's step (what instantiating it in a configuration file writes).
 */
async function revisionAllowed(params: {
	reads: JudgeReads
	place: Extract<ValuePlace, { kind: 'revision' }>
	before: string | undefined
	after: string
}): Promise<boolean> {
	const { reads, place, before, after } = params
	if (before !== undefined) return Number(after) > Number(before)
	const types = await reads.valueTypes()
	const given = await readTypeAttributeValues(reads.guard.query, {
		nodes: [{ record: place.ln, dataObject: REVISION_TAGS.namePlate }],
		attribute: PARAMETER_REVISION_ATTRIBUTE,
		types,
	})
	const typed = given.get(place.ln.id)?.[0]?.value
	return typed !== undefined && raisedRevision({ file: typed, project: typed }) === after.trim()
}

/**
 * A data object or data attribute instance created: only what a supervision's type already defines, the control block
 * reference (`GoCBRef` / `SvCBRef` and its `setSrcRef`) of a supervising logical node and the name plate `paramRev`
 * of a logical node whose supervision the batch writes or of its logical device's LN0, each with its name and no other
 * attribute (a `valKind` or `valImport` would override the type's). What it holds beyond a data attribute and its `Val`
 * is no dataflow action either; any other is no dataflow action.
 */
async function judgeInstanceCreated(params: {
	reads: JudgeReads
	record: RawRecord
	ied: FixedIed
}): Promise<DataflowWriteVerdict> {
	const { reads, record, ied } = params
	const contents = await reads.guard.contentsOf(ied)
	const [first, second] = ancestryOf({ contents, reads, record })
	const name = storedAttribute({ record, name: NAME_ATTRIBUTE })
	const [dataObject, ln] = record.tagName === 'DAI' ? [first, second] : [record, first]
	const attribute = record.tagName === 'DAI' ? name : undefined
	if (!dataObject || !ln || dataObject.tagName !== 'DOI') return 'not-a-dataflow-action'
	// the instance takes the type as it is: nothing but its name, never a valKind or a valImport overriding the type's
	if (record.attributes.some((stored) => stored.name !== NAME_ATTRIBUTE))
		return 'not-a-dataflow-action'
	const dataObjectName = storedAttribute({ record: dataObject, name: NAME_ATTRIBUTE })
	const lnClass = storedAttribute({ record: ln, name: 'lnClass' })
	const supervising = SUPERVISION_KINDS.some(
		(kind) =>
			ln.tagName === SUPERVISION_LN_TAG &&
			kind.lnClass === lnClass &&
			kind.dataObject === dataObjectName,
	)
	if (supervising && (attribute === undefined || attribute === SUPERVISION_REFERENCE_ATTRIBUTE))
		return 'allowed'
	const revision =
		dataObjectName === REVISION_TAGS.namePlate &&
		REVISION_TAGS.logicalNodes.has(ln.tagName) &&
		(attribute === undefined || attribute === PARAMETER_REVISION_ATTRIBUTE)
	return revision && supervisionWrittenUnder({ contents, reads, node: ln })
		? 'allowed'
		: 'not-a-dataflow-action'
}

/**
 * Where a `Val` sits: the `setSrcRef` of a supervising data object (`GoCBRef` in an `LGOS`, `SvCBRef` in an `LSVS`), or
 * the `paramRev` of a logical node's name plate; neither, `undefined`.
 */
function valuePlaceOf(params: {
	contents: IedContents
	reads: JudgeReads
	value: RawRecord
}): ValuePlace | undefined {
	const { contents, reads, value } = params
	const [attribute, dataObject, ln] = ancestryOf({ contents, reads, record: value })
	if (!attribute || !dataObject || !ln) return undefined
	if (attribute.tagName !== 'DAI' || dataObject.tagName !== 'DOI') return undefined
	const attributeName = storedAttribute({ record: attribute, name: NAME_ATTRIBUTE })
	const dataObjectName = storedAttribute({ record: dataObject, name: NAME_ATTRIBUTE })
	if (attributeName === SUPERVISION_REFERENCE_ATTRIBUTE && ln.tagName === SUPERVISION_LN_TAG) {
		const lnClass = storedAttribute({ record: ln, name: 'lnClass' })
		const supervising = SUPERVISION_KINDS.some(
			(kind) => kind.lnClass === lnClass && kind.dataObject === dataObjectName,
		)
		return supervising ? { kind: 'supervision', ln } : undefined
	}
	if (
		attributeName === PARAMETER_REVISION_ATTRIBUTE &&
		dataObjectName === REVISION_TAGS.namePlate &&
		REVISION_TAGS.logicalNodes.has(ln.tagName)
	)
		return { kind: 'revision', ln }
	return undefined
}

/** Whether the batch writes a supervision's reference in a logical node, or, for an LN0, in its logical device. */
function supervisionWrittenUnder(params: {
	contents: IedContents
	reads: JudgeReads
	node: RawRecord
}): boolean {
	const { contents, reads, node } = params
	return reads.batch.some((operation) => {
		const value = recordOfOperation({ operation })
		if (value.tagName !== 'Val') return false
		const place = valuePlaceOf({ contents, reads, value })
		if (place?.kind !== 'supervision') return false
		if (place.ln.id === node.id) return true
		return node.tagName === REVISION_TAGS.logicalNodeZero && place.ln.parent?.id === node.parent?.id
	})
}

/** Whether a supervision's reference names a control block of an IED of the project, before or after the batch. */
async function namesOwnControlBlock(params: {
	reads: JudgeReads
	value: string
	ied: FixedIed
}): Promise<boolean> {
	const { reads, value, ied } = params
	const ownNames = await reads.ownNames()
	const subscriber = { tagName: IED_TAG, id: ied.id } as const
	for (const { iedSection } of await reads.clientViews()) {
		const namesById = new Map([...iedSection.iedByName].map(([name, ref]) => [ref.id, name]))
		for (const controlBlock of iedSection.controlBlocks.values()) {
			const publisher = namesById.get(controlBlock.ied.id)
			if (publisher === undefined || !ownNames.has(publisher)) continue
			if (referenceFormsOf({ controlBlock, subscriber }).includes(value)) return true
		}
	}
	return false
}

async function judgeSource(params: {
	reads: JudgeReads
	source: string | undefined
}): Promise<DataflowWriteVerdict> {
	const { reads, source } = params
	if (source === undefined) return 'not-a-dataflow-action'
	return (await isOwnName({ reads, name: source })) ? 'allowed' : 'source-of-other-project'
}

/** The control blocks of a data set's logical node naming it, now or before the batch changed their `datSet`. */
function controlBlocksSending(params: {
	reads: JudgeReads
	contents: IedContents
	dataSet: RawRecord
}): RawRecord[] {
	const { reads, contents, dataSet } = params
	const name = storedAttribute({ record: dataSet, name: NAME_ATTRIBUTE })
	return [...CAPABILITY_BY_CONTROL_BLOCK.keys()].flatMap((tagName) =>
		(contents.byTag.get(tagName) ?? []).filter(
			(block) =>
				block.parent?.id === dataSet.parent?.id &&
				(storedAttribute({ record: block, name: CONTROL_BLOCK_DATA_SET_ATTRIBUTE }) === name ||
					(reads.sentBefore.has(block.id) && reads.sentBefore.get(block.id) === name)),
		),
	)
}

/** Whether the data set a control block names is one the transaction removes from its logical node. */
function sendsDeletedDataSet(params: { reads: JudgeReads; controlBlock: RawRecord }): boolean {
	const { reads, controlBlock } = params
	const name = storedAttribute({ record: controlBlock, name: CONTROL_BLOCK_DATA_SET_ATTRIBUTE })
	if (name === undefined) return false
	return [...reads.deleted.values()].some(
		(record) =>
			record.tagName === 'DataSet' &&
			record.parent?.id === controlBlock.parent?.id &&
			storedAttribute({ record, name: NAME_ATTRIBUTE }) === name,
	)
}

/** The data set name each control block whose `datSet` the operations change named first. */
function dataSetsSentBefore(params: {
	operations: readonly Scl.Operation[]
}): ReadonlyMap<string, string | undefined> {
	const { operations } = params
	const before = new Map<string, string | undefined>()
	for (const operation of operations) {
		if (operation.status !== 'updated' || before.has(operation.oldRecord.id)) continue
		const { oldRecord, newRecord } = operation
		if (!CAPABILITY_BY_CONTROL_BLOCK.has(oldRecord.tagName)) continue
		const name = storedAttribute({ record: oldRecord, name: CONTROL_BLOCK_DATA_SET_ATTRIBUTE })
		if (name !== storedAttribute({ record: newRecord, name: CONTROL_BLOCK_DATA_SET_ATTRIBUTE }))
			before.set(oldRecord.id, name)
	}
	return before
}

/** The data set a control block sends, in its logical node. */
function dataSetSentBy(params: {
	contents: IedContents
	controlBlock: RawRecord
}): RawRecord | undefined {
	const { contents, controlBlock } = params
	const name = storedAttribute({ record: controlBlock, name: CONTROL_BLOCK_DATA_SET_ATTRIBUTE })
	return (contents.byTag.get('DataSet') ?? []).find(
		(dataSet) =>
			dataSet.parent?.id === controlBlock.parent?.id &&
			storedAttribute({ record: dataSet, name: NAME_ATTRIBUTE }) === name,
	)
}

/** How many report instances a report control block holds: its `RptEnabled` max, one without it. */
function reportInstancesOf(params: { contents: IedContents; block: RawRecord }): number {
	const { contents, block } = params
	const container = block.children
		.map((child) => contents.byId.get(child.id))
		.find((record) => record?.tagName === CLIENTS_CONTAINER_TAG)
	return container ? maxClientsOf({ record: container }) : DEFAULT_MAX_CLIENTS
}

/**
 * The Services element of the given tag that rules a record, with the access point it rules (`scope`): its access
 * point's first, else its IED's (no scope: the whole IED), as the unused-data cleanup reads them ({@link serviceOf}).
 */
async function capabilityOf(params: {
	reads: JudgeReads
	record: RawRecord
	ied: FixedIed
	tagName: Scl.ElementsOf
}): Promise<RuledCapability> {
	const { reads, record, ied, tagName } = params
	const contents = await reads.guard.contentsOf(ied)
	const services = (contents.byTag.get(tagName) ?? []).map((capability) => ({
		record: capability,
		ied,
		ancestry: ancestryOf({ contents, reads, record: capability }),
	}))
	const service = serviceOf({
		node: { ied, ancestry: ancestryOf({ contents, reads, record }) },
		services,
		tagName,
	})
	const scope = service?.ancestry.find((ancestor) => ancestor.tagName === ACCESS_POINT_TAG)
	return { capability: service?.record, scope }
}

/** A record's parents up to its IED, nearest first, through the IED's records and the batch's. */
function ancestryOf(params: {
	contents: IedContents
	reads: JudgeReads
	record: RawRecord
}): RawRecord[] {
	const { contents, reads, record } = params
	const ancestry: RawRecord[] = []
	for (let parent = record.parent; parent;) {
		const found = contents.byId.get(parent.id) ?? reads.created.get(parent.id)
		if (!found) break
		ancestry.push(found)
		if (found.tagName === IED_TAG) break
		parent = found.parent
	}
	return ancestry
}

/** The access point a record of the IED sits in, climbing its parents through the IED and the batch's records. */
function accessPointOf(params: {
	contents: IedContents
	reads: JudgeReads
	record: RawRecord
}): RawRecord | undefined {
	const { contents, reads, record } = params
	for (let current: RawRecord | undefined = record; current;) {
		if (current.tagName === ACCESS_POINT_TAG) return current
		if (!current.parent) return undefined
		current = contents.byId.get(current.parent.id) ?? reads.created.get(current.parent.id)
	}
	return undefined
}

/** The IED's records of a tag, those in the access point given only when one is. */
function recordsIn(params: {
	contents: IedContents
	reads: JudgeReads
	tagName: string
	scope: RawRecord | undefined
}): readonly RawRecord[] {
	const { contents, reads, tagName, scope } = params
	const records = contents.byTag.get(tagName) ?? []
	if (!scope) return records
	return records.filter((record) => accessPointOf({ contents, reads, record })?.id === scope.id)
}

/** Whether a control block's revision went up. */
function revisionRaised(params: { oldRecord: RawRecord; newRecord: RawRecord }): boolean {
	const { oldRecord, newRecord } = params
	const before = Number(
		storedAttribute({ record: oldRecord, name: CONTROL_BLOCK_REVISION_ATTRIBUTE }) ?? 0,
	)
	const after = Number(
		storedAttribute({ record: newRecord, name: CONTROL_BLOCK_REVISION_ATTRIBUTE }) ?? 0,
	)
	return after > before
}

function withinCount(params: {
	count: number
	capability: RawRecord | undefined
}): DataflowWriteVerdict {
	const { count, capability } = params
	if (!capability) return 'over-capability'
	const max = storedAttribute({ record: capability, name: CAPABILITY_MAX_ATTRIBUTE })
	return max !== undefined && count <= Number(max) ? 'allowed' : 'over-capability'
}

/**
 * Whether a configured data set may change under its `ConfDataSet`: `modify` not false, and no more entries before the
 * transaction than its `maxAttributes` ({@link dataSetModifiability}).
 */
async function mayChangeDataSet(params: {
	reads: JudgeReads
	dataSet: RawRecord
	ied: FixedIed
	capability: RawRecord | undefined
}): Promise<boolean> {
	const { reads, dataSet, ied, capability } = params
	const contents = await reads.guard.contentsOf(ied)
	const entries = reads.entriesBefore({ dataSet: contents.byId.get(dataSet.id) ?? dataSet })
	return dataSetModifiability({ service: capability, entries }) === 'modifiable'
}

/**
 * The entries the transaction or the batch wrote, with the data set each stood in before the transaction: an entry's
 * first operation, the transaction's first, tells where it stood (none for an entry created).
 */
function entriesMovedOf(params: {
	operations: readonly (readonly Scl.Operation[])[]
}): EntriesMoved {
	const written = new Set<string>()
	const heldBy = new Map<string, Set<string>>()
	for (const operations of params.operations) {
		for (const operation of operations) {
			const { id, tagName } = recordOfOperation({ operation })
			if (tagName !== 'FCDA' || written.has(id)) continue
			written.add(id)
			const dataSetId = operation.status === 'created' ? undefined : operation.oldRecord.parent?.id
			if (!dataSetId) continue
			const held = heldBy.get(dataSetId) ?? new Set<string>()
			held.add(id)
			heldBy.set(dataSetId, held)
		}
	}
	return { written, heldBy }
}

/**
 * How many entries a data set held before the transaction: those it holds as read and nothing wrote, with those it
 * held before among the entries written.
 */
function countEntriesBefore(params: { dataSet: RawRecord; moved: EntriesMoved }): number {
	const { dataSet, moved } = params
	const untouched = dataSet.children.filter(
		(child) => child.tagName === 'FCDA' && !moved.written.has(child.id),
	).length
	return untouched + (moved.heldBy.get(dataSet.id)?.size ?? 0)
}

async function isOwnName(params: {
	reads: JudgeReads
	name: string | undefined
}): Promise<boolean> {
	const { reads, name } = params
	return name !== undefined && (await reads.ownNames()).has(name)
}

/** The data sets whose entries the operations add, remove or reorder. */
function changedDataSetIds(params: { operations: readonly Scl.Operation[] }): ReadonlySet<string> {
	const { operations } = params
	const ids = new Set<string>()
	for (const operation of operations) {
		const record = recordOfOperation({ operation })
		if (record.tagName === 'FCDA' && record.parent && operation.status !== 'updated')
			ids.add(record.parent.id)
		if (record.tagName === 'DataSet' && operation.status === 'updated') ids.add(record.id)
	}
	return ids
}

function sameChildIds(params: { oldRecord: RawRecord; newRecord: RawRecord }): boolean {
	const { oldRecord, newRecord } = params
	const before = new Set(oldRecord.children.map((child) => child.id))
	return (
		before.size === newRecord.children.length &&
		newRecord.children.every((child) => before.has(child.id))
	)
}
