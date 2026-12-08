import {
	FCDA_LOGICAL_NODE_PAIR,
	LOGICAL_NODE_ADDRESS_ROLES,
} from '../constants/data-cleanup.constants'
import { EXT_REF_LOGICAL_NODE_PAIR } from '../constants/ext-ref-state.constants'
import { dataCleanupCapability } from './data-cleanup-capability'
import { resolveControlBlock } from './resolve-control-block'

import {
	DATAFLOW_ENGINEERING_RIGHT,
	ENGINEERING_RIGHT_ATTRIBUTE,
	NAME_ATTRIBUTE,
} from '@/v2019C1/constants/attribute-names.constants'
import { IED_TAG } from '@/v2019C1/constants/element-tags.constants'
import { readAttribute, readAttributes } from '@/v2019C1/helpers'
import { allClientsOwn, clientsOfDataSet } from '@/v2019C1/hooks/shared/data-set-clients'
import { confRevChangesOf } from '@/v2019C1/hooks/shared/data-set-entry'
import { DATAFLOW_IED_REASON } from '@/v2019C1/hooks/shared/fixed-ied-writes.constants'
import { isOwnProjectIed } from '@/v2019C1/hooks/shared/own-project'
import { isReceivedDataflowIed } from '@/v2019C1/hooks/shared/received-dataflow-ieds'
import { storedAttribute } from '@/v2019C1/hooks/shared/stored-attribute'

import type { KeptCleanup } from '../transaction/unsubscribe.types'
import type { ReceivedDataflowRights } from './data-cleanup-capability.types'
import type { DataflowContext } from './dataflow-context.types'
import type { ControlBlockNode, IedNode, IedSection } from './ied-section.types'
import type { SubscriptionBookkeeping } from './plan-subscription-bookkeeping.types'
import type {
	ConfRevChange,
	CleanupConfRevNotRaised,
	PlanUnusedDataCleanupParams,
	UnusedDataCleanupPlan,
	WholeDataSetsPlan,
} from './plan-unused-data-cleanup.types'
import type { UnusedDataSection } from './unused-data-section.types'

/** The plan of a call that removes no publisher data. */
export function emptyUnusedDataCleanupPlan(): UnusedDataCleanupPlan {
	return {
		fcdas: [],
		dataSets: [],
		controlBlocks: [],
		confRevs: [],
		confRevsNotRaised: [],
		kept: [],
	}
}

/** Plans publisher data cleanup after the given subscriptions end. Reads only the cached dataflow context. */
export async function planUnusedDataCleanup(
	params: PlanUnusedDataCleanupParams,
): Promise<UnusedDataCleanupPlan> {
	const { context, ending, bookkeeping } = params
	const section = await context.iedSection()
	const unusedData = await context.unusedDataSection()
	const byControlBlock = await context.extRefsByControlBlock()
	const endingIds = new Set(ending.map((extRef) => extRef.record.id))
	const affected = await affectedControlBlocks(params)

	const deletedRegistrations = deletedRegistrationIds({ bookkeeping })
	const retainedRegistrations = controlBlockIdsWithRegistrations({
		section,
		deletedRegistrations,
	})
	const dataSets = unusedData.dataSets.filter((dataSet) =>
		[...affected.values()].some((controlBlock) => dataSetNamed({ controlBlock, dataSet })),
	)
	const readersByDataSet = new Map<string, IedNode<'ExtRef'>[]>()
	for (const dataSet of dataSets) {
		const readers = [...section.controlBlocks.values()].flatMap((controlBlock) => {
			if (!dataSetNamed({ controlBlock, dataSet })) return []
			return (byControlBlock.get(controlBlock.record.id) ?? []).filter(
				(extRef) => !endingIds.has(extRef.record.id),
			)
		})
		readersByDataSet.set(dataSet.record.id, readers)
	}

	const entriesByDataSet = entriesByDataSetOf({ unusedData })
	const receivedDataflow = await readReceivedDataflowRights({
		context,
		section,
		unusedData,
		byControlBlock,
		dataSets,
	})
	const entries = keepWholeDataSets({
		unusedData,
		entriesByDataSet,
		receivedDataflow,
		planned: planFcdas({
			section,
			unusedData,
			readersByDataSet,
			retainedRegistrations,
			receivedDataflow,
		}),
	})
	const sets = planDataSets({
		section,
		unusedData,
		dataSets,
		removedFcdas: new Set(entries.fcdas.map((fcda) => fcda.record.id)),
		neverEmptied: entries.neverEmptied,
		entriesByDataSet,
		receivedDataflow,
	})
	const blocks = planControlBlocks({
		receivedDataflow,
		unusedData,
		affected,
		byControlBlock,
		endingIds,
		deletedRegistrations,
		removedDataSetIds: new Set(sets.dataSets.map((dataSet) => dataSet.record.id)),
	})
	const { changes: confRevs, notRaised: confRevsNotRaised } = planConfRevs({
		sectionControlBlocks: [...section.controlBlocks.values()],
		dataSets,
		removedDataSets: new Set(sets.dataSets.map((dataSet) => dataSet.record.id)),
		removedFcdas: new Set(entries.fcdas.map((fcda) => fcda.record.id)),
		deletedControlBlocks: new Set(
			blocks.controlBlocks.map((controlBlock) => controlBlock.record.id),
		),
	})
	return {
		fcdas: entries.fcdas,
		...sets,
		...blocks,
		confRevs,
		confRevsNotRaised,
		kept: [...entries.kept, ...sets.kept, ...blocks.kept],
	}
}

/**
 * The data set rule of the IEDs received from another project with the `dataflow` right, for the data sets in reach:
 * whether every client of each is this project's ({@link clientsOfDataSet}, as the commit judges it: the registrations,
 * the inputs and the log control blocks of the section read once). The Header is read only when a data set in reach
 * sits in a `dataflow` IED naming an owner; nothing else is read.
 */
async function readReceivedDataflowRights(params: {
	context: DataflowContext
	section: IedSection
	unusedData: UnusedDataSection
	byControlBlock: ReadonlyMap<string, readonly IedNode<'ExtRef'>[]>
	dataSets: readonly IedNode<'DataSet'>[]
}): Promise<ReceivedDataflowRights | undefined> {
	const { context, section, unusedData, byControlBlock, dataSets } = params
	const iedOf = new Map(
		dataSets.flatMap((dataSet) => {
			const ied = dataSet.ancestry.find((record) => record.tagName === IED_TAG)
			return ied ? [[dataSet.record.id, ied] as const] : []
		}),
	)
	const namesOwner = [...iedOf.values()].some(
		(ied) =>
			readAttribute({ record: ied, name: ENGINEERING_RIGHT_ATTRIBUTE }) ===
				DATAFLOW_ENGINEERING_RIGHT && !isOwnProjectIed({ ied, projectId: undefined }),
	)
	if (!namesOwner) return undefined
	const projectId = await context.projectId()
	const ownNames = new Set(
		unusedData.ieds.flatMap((ied) => {
			const name = storedAttribute({ record: ied, name: NAME_ATTRIBUTE })
			return name !== undefined && isOwnProjectIed({ ied, projectId }) ? [name] : []
		}),
	)
	const views = [{ iedSection: section, extRefsByControlBlock: byControlBlock }]
	const logControls = unusedData.logControls.map((logControl) => logControl.record)
	const allClientsOwnByDataSet = new Map<string, boolean>()
	for (const dataSet of dataSets) {
		const ied = iedOf.get(dataSet.record.id)
		if (!ied || !isReceivedDataflowIed({ ied, projectId })) continue
		const clients = clientsOfDataSet({
			dataSet: dataSet.record,
			views,
			logControls,
		})
		allClientsOwnByDataSet.set(dataSet.record.id, allClientsOwn({ clients, ownNames }))
	}
	return { projectId, allClientsOwnByDataSet }
}

/**
 * The entries planned, but a data set of a received dataflow IED is never emptied: its control block stays (the
 * `dataflow` right keeps it) and a data set holds one entry at least, so when every entry of it would go, none goes,
 * each kept with the right; the data set is then kept too (`neverEmptied`).
 */
function keepWholeDataSets(params: {
	planned: Pick<UnusedDataCleanupPlan, 'fcdas' | 'kept'>
	unusedData: UnusedDataSection
	entriesByDataSet: ReadonlyMap<string, readonly IedNode<'FCDA'>[]>
	receivedDataflow: ReceivedDataflowRights | undefined
}): WholeDataSetsPlan {
	const { planned, unusedData, entriesByDataSet, receivedDataflow } = params
	const removed = new Set(planned.fcdas.map((fcda) => fcda.record.id))
	const neverEmptied = new Set(
		[...(receivedDataflow?.allClientsOwnByDataSet.keys() ?? [])].filter((dataSetId) =>
			(entriesByDataSet.get(dataSetId) ?? []).every((fcda) => removed.has(fcda.record.id)),
		),
	)
	function whole(fcda: IedNode<'FCDA'>): boolean {
		return neverEmptied.has(fcda.record.parent?.id ?? '')
	}
	const position = new Map(unusedData.fcdas.map((fcda, index) => [fcda.record.id, index]))
	const kept = [
		...planned.kept,
		...planned.fcdas
			.filter(whole)
			.map((fcda): KeptCleanup => ({ element: fcda.ref, why: DATAFLOW_IED_REASON })),
	].sort(function inDocumentOrder(first, second) {
		return (position.get(first.element.id) ?? 0) - (position.get(second.element.id) ?? 0)
	})
	return { fcdas: planned.fcdas.filter((fcda) => !whole(fcda)), kept, neverEmptied }
}

/** The entries of each data set read, by data set id, in document order: grouped once per call. */
function entriesByDataSetOf(params: {
	unusedData: UnusedDataSection
}): ReadonlyMap<string, readonly IedNode<'FCDA'>[]> {
	const entries = new Map<string, IedNode<'FCDA'>[]>()
	for (const fcda of params.unusedData.fcdas) {
		const dataSetId = fcda.record.parent?.id
		if (dataSetId === undefined) continue
		const group = entries.get(dataSetId)
		if (group) group.push(fcda)
		else entries.set(dataSetId, [fcda])
	}
	return entries
}

function deletedRegistrationIds(params: {
	bookkeeping: SubscriptionBookkeeping
}): ReadonlySet<string> {
	return new Set(
		params.bookkeeping.registrations
			.filter((operation) => operation.effect === 'deleted')
			.map((operation) => operation.element.id),
	)
}

function controlBlockIdsWithRegistrations(params: {
	section: IedSection
	deletedRegistrations: ReadonlySet<string>
}): ReadonlySet<string> {
	return new Set(
		[...params.section.controlBlocks.values()].flatMap((controlBlock) =>
			controlBlock.registrations.some(
				(registration) => !params.deletedRegistrations.has(registration.record.id),
			)
				? [controlBlock.record.id]
				: [],
		),
	)
}

async function affectedControlBlocks(
	params: PlanUnusedDataCleanupParams,
): Promise<ReadonlyMap<string, ControlBlockNode>> {
	const { context, ending } = params
	const affected = new Map<string, ControlBlockNode>()
	for (const extRef of ending) {
		const controlBlock = await resolveControlBlock({ extRef, context })
		if (controlBlock) affected.set(controlBlock.record.id, controlBlock)
	}
	return affected
}

function planFcdas(params: {
	section: IedSection
	unusedData: UnusedDataSection
	readersByDataSet: ReadonlyMap<string, IedNode<'ExtRef'>[]>
	retainedRegistrations: ReadonlySet<string>
	receivedDataflow: ReceivedDataflowRights | undefined
}): Pick<UnusedDataCleanupPlan, 'fcdas' | 'kept'> {
	const { section, unusedData, readersByDataSet, retainedRegistrations, receivedDataflow } = params
	const fcdas: IedNode<'FCDA'>[] = []
	const kept: KeptCleanup[] = []
	const retainedDataSets = new Set(
		[...section.controlBlocks.values()].flatMap((controlBlock) =>
			retainedRegistrations.has(controlBlock.record.id)
				? unusedData.dataSets
						.filter((dataSet) => dataSetNamed({ controlBlock, dataSet }))
						.map((dataSet) => dataSet.record.id)
				: [],
		),
	)
	for (const fcda of unusedData.fcdas.filter((entry) =>
		readersByDataSet.has(entry.record.parent?.id ?? ''),
	)) {
		const readers = readersByDataSet.get(fcda.record.parent?.id ?? '') ?? []
		const dataSet = unusedData.dataSets.find(
			(candidate) => candidate.record.id === fcda.record.parent?.id,
		)
		const senders =
			dataSet === undefined
				? []
				: [...section.controlBlocks.values()].filter((controlBlock) =>
						dataSetNamed({ controlBlock, dataSet }),
					)
		const dataSetCapability = dataSet
			? dataCleanupCapability({ node: dataSet, unusedData, senders, receivedDataflow })
			: 'not-modifiable'
		const capability =
			dataSetCapability === 'modifiable' || readers.some((reader) => readsFcda({ reader, fcda }))
				? dataCleanupCapability({ node: fcda, unusedData, receivedDataflow })
				: dataSetCapability
		if (capability !== 'modifiable') {
			kept.push({ element: fcda.ref, why: capability })
		} else if (retainedDataSets.has(fcda.record.parent?.id ?? '')) {
			kept.push({ element: fcda.ref, why: 'used' })
		} else if (readers.some((reader) => readsFcda({ reader, fcda }))) {
			kept.push({ element: fcda.ref, why: 'used' })
		} else {
			fcdas.push(fcda)
		}
	}
	return { fcdas, kept }
}

function planDataSets(params: {
	section: IedSection
	unusedData: UnusedDataSection
	dataSets: IedNode<'DataSet'>[]
	removedFcdas: ReadonlySet<string>
	neverEmptied: ReadonlySet<string>
	entriesByDataSet: ReadonlyMap<string, readonly IedNode<'FCDA'>[]>
	receivedDataflow: ReceivedDataflowRights | undefined
}): Pick<UnusedDataCleanupPlan, 'dataSets' | 'kept'> {
	const {
		section,
		unusedData,
		dataSets,
		removedFcdas,
		neverEmptied,
		entriesByDataSet,
		receivedDataflow,
	} = params
	const kept: KeptCleanup[] = []
	const dataSetsRemoved: IedNode<'DataSet'>[] = []
	for (const dataSet of dataSets) {
		const senders = [...section.controlBlocks.values()].filter((controlBlock) =>
			dataSetNamed({ controlBlock, dataSet }),
		)
		const capability = dataCleanupCapability({
			node: dataSet,
			unusedData,
			senders,
			receivedDataflow,
		})
		if (capability !== 'modifiable') {
			kept.push({ element: dataSet.ref, why: capability })
			continue
		}
		if (neverEmptied.has(dataSet.record.id)) {
			kept.push({ element: dataSet.ref, why: DATAFLOW_IED_REASON })
			continue
		}
		const entries = entriesByDataSet.get(dataSet.record.id) ?? []
		if (entries.some((entry) => !removedFcdas.has(entry.record.id))) {
			kept.push({ element: dataSet.ref, why: 'used' })
			continue
		}
		dataSetsRemoved.push(dataSet)
	}
	return { dataSets: dataSetsRemoved, kept }
}

function planControlBlocks(params: {
	receivedDataflow: ReceivedDataflowRights | undefined
	unusedData: UnusedDataSection
	affected: ReadonlyMap<string, ControlBlockNode>
	byControlBlock: ReadonlyMap<string, readonly IedNode<'ExtRef'>[]>
	endingIds: ReadonlySet<string>
	deletedRegistrations: ReadonlySet<string>
	removedDataSetIds: ReadonlySet<string>
}): Pick<UnusedDataCleanupPlan, 'controlBlocks' | 'kept'> {
	const {
		receivedDataflow,
		unusedData,
		affected,
		byControlBlock,
		endingIds,
		deletedRegistrations,
		removedDataSetIds,
	} = params
	const kept: KeptCleanup[] = []
	const controlBlocks: ControlBlockNode[] = []
	for (const controlBlock of affected.values()) {
		const capability = dataCleanupCapability({ node: controlBlock, unusedData, receivedDataflow })
		if (capability !== 'modifiable') {
			kept.push({ element: controlBlock.ref, why: capability })
			continue
		}
		const dataSet = unusedData.dataSets.find((candidate) =>
			dataSetNamed({ controlBlock, dataSet: candidate }),
		)
		const bound = (byControlBlock.get(controlBlock.record.id) ?? []).some(
			(extRef) => !endingIds.has(extRef.record.id),
		)
		const registered = controlBlock.registrations.some(
			(registration) => !deletedRegistrations.has(registration.record.id),
		)
		const sendsData =
			readAttribute({
				record: controlBlock.record,
				name: 'datSet',
				defaults: 'none',
			}) !== undefined && !removedDataSetIds.has(dataSet?.record.id ?? '')
		if (bound || registered || sendsData) {
			kept.push({ element: controlBlock.ref, why: 'used' })
			continue
		}
		controlBlocks.push(controlBlock)
	}
	return { controlBlocks, kept }
}

function planConfRevs(params: {
	sectionControlBlocks: ControlBlockNode[]
	dataSets: IedNode<'DataSet'>[]
	removedDataSets: ReadonlySet<string>
	removedFcdas: ReadonlySet<string>
	deletedControlBlocks: ReadonlySet<string>
}): { changes: ConfRevChange[]; notRaised: CleanupConfRevNotRaised[] } {
	const { sectionControlBlocks, dataSets, removedDataSets, removedFcdas, deletedControlBlocks } =
		params
	const changes = new Map<string, ConfRevChange>()
	const notRaised = new Map<string, CleanupConfRevNotRaised>()
	for (const dataSet of dataSets) {
		const structureChanged =
			removedDataSets.has(dataSet.record.id) ||
			dataSet.record.children.some((child) => removedFcdas.has(child.id))
		if (!structureChanged) continue
		const blocks = sectionControlBlocks.filter((controlBlock) =>
			dataSetNamed({ controlBlock, dataSet }),
		)
		const { raises, refusals } = confRevChangesOf({
			dataSetName: readAttribute({
				record: dataSet.record,
				name: 'name',
				defaults: 'none',
			}),
			blocks: blocks.map((controlBlock) => controlBlock.record),
		})
		for (const refusal of refusals) {
			const controlBlock = blocks.find((block) => block.record.id === refusal.block.id)
			if (!controlBlock || deletedControlBlocks.has(controlBlock.record.id)) continue
			notRaised.set(controlBlock.record.id, {
				controlBlock,
				value: refusal.value,
				refusal: refusal.refusal,
			})
		}
		for (const raise of raises) {
			const controlBlock = blocks.find((block) => block.record.id === raise.block.id)
			if (!controlBlock || deletedControlBlocks.has(controlBlock.record.id)) continue
			changes.set(controlBlock.record.id, {
				controlBlock,
				from:
					readAttribute({
						record: controlBlock.record,
						name: 'confRev',
						defaults: 'none',
					}) ?? '',
				to: raise.confRev,
			})
		}
	}
	return { changes: [...changes.values()], notRaised: [...notRaised.values()] }
}

/** Whether the control block sends the data set: it names it, and both sit in the same logical node (names are unique only there). */
export function dataSetNamed(params: {
	controlBlock: ControlBlockNode
	dataSet: IedNode<'DataSet'>
}): boolean {
	const { controlBlock, dataSet } = params
	return (
		controlBlock.ln?.id === dataSet.ln?.id &&
		readAttribute({ record: controlBlock.record, name: 'datSet', defaults: 'none' }) ===
			readAttribute({ record: dataSet.record, name: 'name', defaults: 'none' })
	)
}

// dialecte-allow shared-export-changed: unchanged, now also read by the subscribe verb to give an ExtRef the address of its entry
/** Whether a data-set entry holds what an ExtRef names: the same logical node and data object, a data attribute left out matching any. */
export function readsFcda(params: { reader: IedNode<'ExtRef'>; fcda: IedNode<'FCDA'> }): boolean {
	const reader = readAttributes({
		record: params.reader.record,
		defaults: 'none',
	})
	const fcda = readAttributes({
		record: params.fcda.record,
		defaults: 'none',
	})
	const readerUuid = reader[EXT_REF_LOGICAL_NODE_PAIR.attribute.uuid]
	const fcdaUuid = fcda[FCDA_LOGICAL_NODE_PAIR.attribute.uuid]
	const sameLogicalNode =
		readerUuid !== undefined && fcdaUuid !== undefined
			? readerUuid === fcdaUuid
			: LOGICAL_NODE_ADDRESS_ROLES.every(
					// a part left out names the same as one written empty (no prefix, no instance)
					(role) =>
						(reader[EXT_REF_LOGICAL_NODE_PAIR.tuple[role] ?? ''] ?? '') ===
						(fcda[FCDA_LOGICAL_NODE_PAIR.tuple[role] ?? ''] ?? ''),
				)
	return (
		sameLogicalNode &&
		reader.doName === fcda.doName &&
		(fcda.daName === undefined || reader.daName === undefined || reader.daName === fcda.daName)
	)
}
