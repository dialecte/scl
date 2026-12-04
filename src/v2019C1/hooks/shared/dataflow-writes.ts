import { allClientsOwn, clientsOfDataSet, registeredIed } from './data-set-clients'
import {
	CAPABILITY_BY_CONTROL_BLOCK,
	CAPABILITY_MAX_ATTRIBUTE,
	CONTROL_BLOCK_DATA_SET_ATTRIBUTE,
	CONTROL_BLOCK_FOLLOWER_ATTRIBUTES,
	CONTROL_BLOCK_REVISION_ATTRIBUTE,
	DATA_SET_CAPABILITY_TAG,
	DATA_SET_MAX_ENTRIES_ATTRIBUTE,
	DATA_SET_MODIFY_ATTRIBUTE,
	EXT_REF_SOURCE_ATTRIBUTES,
	EXT_REF_SOURCE_IED_ATTRIBUTE,
	IED_OWNER_ATTRIBUTE,
	REGISTRATION_ADDRESS_ATTRIBUTES,
	SERVICES_TAG,
} from './dataflow-writes.constants'
import { recordOfOperation } from './operation-record'
import { isOwnProjectIed, readOwnProjectIedNames } from './own-project'
import { changedAttributeNames } from './record-ops'
import { storedAttribute } from './stored-attribute'

import { NAME_ATTRIBUTE } from '@/v2019C1/constants/attribute-names.constants'
import { ACCESS_POINT_TAG, IED_TAG } from '@/v2019C1/constants/element-tags.constants'
import {
	CLIENTS_CONTAINER_TAG,
	DEFAULT_MAX_CLIENTS,
	IED_NAME_PARENTS,
} from '@/v2019C1/extensions/dataflow/constants/subscribe.constants'
import { extRefsByControlBlockOf } from '@/v2019C1/extensions/dataflow/query/ext-refs-by-control-block'
import { readIedSectionSnapshots } from '@/v2019C1/extensions/dataflow/query/ied-section'
import { maxClientsOf } from '@/v2019C1/extensions/dataflow/query/max-clients-of'
import { readProjectId } from '@/v2019C1/extensions/dataflow/query/own-fix-ied'
import { BOOLEAN_TRUE_VALUES } from '@/v2019C1/extensions/dataflow/query/plan-subscription-bookkeeping.constants'

import type { DataSetClientsView } from './data-set-clients.types'
import type {
	DataflowWriteJudge,
	DataflowWriteVerdict,
	IedContents,
	JudgeReads,
	RawRecord,
	RuledCapability,
} from './dataflow-writes.types'
import type { FixedIed } from './fixed-ied-writes.types'
import type { Scl, Config } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'

/**
 * The judge of the writes inside IEDs received from another project with the `dataflow` right: the importing
 * project's dataflow actions are allowed, every other write is refused with its reason.
 * - A subscriber (`IEDName`) or client (`ClientLN`) of the project registered in a control block the document held,
 *   a client within its `RptEnabled` max; such a registration removed, or renamed to another IED of the project.
 * - Data sets and control blocks added within the IED's Services (`max`; the access point's Services first, counting
 *   that access point's records), with
 *   whatever they hold; entries added within `maxAttributes`.
 * - A data set's entries removed or reordered, or the data set removed when no control block sends it, only when
 *   every client of the data set belongs to the project and the data set may change (`ConfDataSet` `modify`).
 * - The revision of a control block raised alone (never lowered) when the transaction changed its data set.
 * - Inputs from IEDs of the project added; an input's source set, changed from one IED of the project to another, or
 *   cleared (no other attribute); an input removed.
 * Everything the operations of the batch create or delete together is judged at its top record. Reads, made once
 * per judge and only when a write needs them: the Header and the IEDs (the project's IED names), and each judged
 * IED's records (one descendant read).
 */
export function createDataflowWriteJudge(
	query: Core.Query<Config>,
	params: { operations: readonly Scl.Operation[] },
): DataflowWriteJudge {
	const { operations } = params
	const created = new Map<string, RawRecord>()
	const deleted = new Map<string, RawRecord>()
	for (const operation of operations) {
		if (operation.status === 'created') created.set(operation.newRecord.id, operation.newRecord)
		if (operation.status === 'deleted') deleted.set(operation.oldRecord.id, operation.oldRecord)
	}
	const changedDataSets = changedDataSetIds({ operations, created })
	const sentBefore = dataSetsSentBefore({ operations })
	const contentsByIed = new Map<string, Promise<IedContents>>()
	const dataSetVerdicts = new Map<string, Promise<DataflowWriteVerdict>>()
	let ownNames: Promise<ReadonlySet<string>> | undefined
	let clientViews: Promise<readonly DataSetClientsView[]> | undefined

	const reads: JudgeReads = {
		query,
		created,
		deleted,
		changedDataSets,
		sentBefore,
		clientViews: function readClientViews() {
			clientViews ??= readDataSetClientViews(query, { operations })
			return clientViews
		},
		dataSetVerdict: function dataSetVerdict({ dataSet, ied }) {
			// one verdict per data set and judge: its entries removed one by one read its clients once
			const known = dataSetVerdicts.get(dataSet.id)
			if (known) return known
			const verdict = judgeDataSetClients({ reads, dataSet, ied })
			dataSetVerdicts.set(dataSet.id, verdict)
			return verdict
		},
		contentsOf: function contentsOf(ied) {
			const known = contentsByIed.get(ied.id)
			if (known) return known
			const read = readIedContents(query, { ied })
			contentsByIed.set(ied.id, read)
			return read
		},
		ownNames: function readOwnNames() {
			ownNames ??= readOwnNamesBeforeAndAfter(query, { operations })
			return ownNames
		},
	}

	return async function judgeDataflowWrite({ operation, ied }) {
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

/**
 * The names of the project's IEDs as the reader stands, with the former names of the project's IEDs the operations
 * renamed or deleted: a registration or an input renamed with its IED still names the project.
 */
async function readOwnNamesBeforeAndAfter(
	query: Core.Query<Config>,
	params: { operations: readonly Scl.Operation[] },
): Promise<ReadonlySet<string>> {
	const projectId = await readProjectId(query)
	const current = await readOwnProjectIedNames(query, { projectId })
	const names = new Set(current)
	for (const operation of params.operations) {
		if (operation.status === 'created' || operation.oldRecord.tagName !== IED_TAG) continue
		if (!isOwnProjectIed({ ied: operation.oldRecord, projectId })) continue
		const name = storedAttribute({ record: operation.oldRecord, name: NAME_ATTRIBUTE })
		if (name !== undefined) names.add(name)
	}
	return names
}

/**
 * The IED section before and after the operations, from one read, with the ExtRefs naming each control block: a data
 * set's clients are those of either.
 */
async function readDataSetClientViews(
	query: Core.Query<Config>,
	params: { operations: readonly Scl.Operation[] },
): Promise<readonly DataSetClientsView[]> {
	const { before, after } = await readIedSectionSnapshots({ query, operations: params.operations })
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
			const contents = await reads.contentsOf(ied)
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
	}
	if (CAPABILITY_BY_CONTROL_BLOCK.has(record.tagName))
		return judgeControlBlockCreated({ reads, record, ied })
	// whatever a data set or control block added with it holds
	return parentCreated ? 'allowed' : 'not-a-dataflow-action'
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
				? (await reads.contentsOf(ied)).byId.get(record.parent.id)
				: undefined
			return dataSet ? judgeDataSetChanged({ reads, dataSet, ied }) : 'not-a-dataflow-action'
		}
		case 'DataSet': {
			const contents = await reads.contentsOf(ied)
			const senders = controlBlocksSending({ reads, contents, dataSet: record })
			if (senders.length > 0) return 'not-a-dataflow-action'
			return judgeDataSetChanged({ reads, dataSet: record, ied })
		}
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
			// an input rebound: from a source of the project (or none) to one of the project; cleared, it goes back to
			// its template
			const formerSource = storedAttribute({
				record: oldRecord,
				name: EXT_REF_SOURCE_IED_ATTRIBUTE,
			})
			const former =
				formerSource === undefined ? 'allowed' : await judgeSource({ reads, source: formerSource })
			if (former !== 'allowed') return former
			const source = storedAttribute({ record: newRecord, name: EXT_REF_SOURCE_IED_ATTRIBUTE })
			return source === undefined ? 'allowed' : judgeSource({ reads, source })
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
			return changed.has(IED_OWNER_ATTRIBUTE) ? 'owner-changed' : 'not-a-dataflow-action'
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
		const contents = await reads.contentsOf(ied)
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
	const contents = await reads.contentsOf(ied)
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
	const contents = await reads.contentsOf(ied)
	const dataSet = record.parent ? contents.byId.get(record.parent.id) : undefined
	if (!dataSet) return 'not-a-dataflow-action'
	const { capability } = await capabilityOf({
		reads,
		record: dataSet,
		ied,
		tagName: DATA_SET_CAPABILITY_TAG,
	})
	if (!reads.created.has(dataSet.id) && !mayModifyDataSets({ capability })) return 'over-capability'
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
	const contents = await reads.contentsOf(ied)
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
	if (!mayModifyDataSets({ capability })) return 'over-capability'
	const contents = await reads.contentsOf(ied)
	const views = await reads.clientViews()
	const logControls = contents.byTag.get('LogControl') ?? []
	const clients = clientsOfDataSet({ dataSet, views, logControls })
	const ownNames = await reads.ownNames()
	return allClientsOwn({ clients, ownNames }) ? 'allowed' : 'data-set-client-of-other-project'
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
 * point's first, else its IED's (no scope: the whole IED). A record of the IED outside any access point reads the IED's.
 */
async function capabilityOf(params: {
	reads: JudgeReads
	record: RawRecord
	ied: FixedIed
	tagName: Scl.ElementsOf
}): Promise<RuledCapability> {
	const { reads, record, ied, tagName } = params
	const contents = await reads.contentsOf(ied)
	const accessPoint = accessPointOf({ contents, reads, record })
	const capabilities = contents.byTag.get(tagName) ?? []
	function servicesOf(holderId: string | undefined): RawRecord | undefined {
		return capabilities.find((capability) => {
			const services = capability.parent ? contents.byId.get(capability.parent.id) : undefined
			return services?.tagName === SERVICES_TAG && services.parent?.id === holderId
		})
	}
	const ofAccessPoint = accessPoint && servicesOf(accessPoint.id)
	if (ofAccessPoint) return { capability: ofAccessPoint, scope: accessPoint }
	return { capability: servicesOf(ied.id), scope: undefined }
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

/** Whether configured data sets may change: a `ConfDataSet` naming `modify` false forbids it. */
function mayModifyDataSets(params: { capability: RawRecord | undefined }): boolean {
	const { capability } = params
	if (!capability) return true
	const modify = storedAttribute({ record: capability, name: DATA_SET_MODIFY_ATTRIBUTE })
	return modify === undefined || BOOLEAN_TRUE_VALUES.has(modify)
}

async function isOwnName(params: {
	reads: JudgeReads
	name: string | undefined
}): Promise<boolean> {
	const { reads, name } = params
	return name !== undefined && (await reads.ownNames()).has(name)
}

/** The data sets whose entries the operations add, remove or reorder. */
function changedDataSetIds(params: {
	operations: readonly Scl.Operation[]
	created: ReadonlyMap<string, RawRecord>
}): ReadonlySet<string> {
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

/** The records under an IED, as the reader stands: one descendant read. */
async function readIedContents(
	query: Core.Query<Config>,
	params: { ied: FixedIed },
): Promise<IedContents> {
	const { ied } = params
	const descendants = (await query.findDescendants({
		tagName: IED_TAG,
		id: ied.id,
	})) as unknown as Readonly<Record<string, readonly RawRecord[] | undefined>>
	const byTag = new Map<string, readonly RawRecord[]>()
	const byId = new Map<string, RawRecord>()
	for (const [tagName, records] of Object.entries(descendants)) {
		const list = records ?? []
		byTag.set(tagName, list)
		for (const record of list) byId.set(record.id, record)
	}
	return { byTag, byId, ied: byId.get(ied.id) }
}
