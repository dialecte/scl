import { buildCascadeOperations } from '../before-delete'
import { paramRevOperations } from './param-rev-operations'
import { SUBSCRIPTION_BOOKKEEPING_PERF_SPAN } from './subscription-bookkeeping.constants'

import { toTrackedRecord, widen } from '@dialecte/core/helpers'

import {
	CONTROL_BLOCK_TAGS,
	EXT_REF_CONTROL_BLOCK_PAIR,
} from '@/v2019C1/extensions/dataflow/constants/control-blocks.constants'
import { createDataflowContext } from '@/v2019C1/extensions/dataflow/query/dataflow-context'
import { readIedSectionSnapshots } from '@/v2019C1/extensions/dataflow/query/ied-section'
import { planSubscriptionBookkeeping } from '@/v2019C1/extensions/dataflow/query/plan-subscription-bookkeeping'
import { resolveControlBlockInSection } from '@/v2019C1/extensions/dataflow/query/resolve-control-block'
import { planParamRevs } from '@/v2019C1/extensions/dataflow/transaction/plan-param-revs'
import { readAttribute } from '@/v2019C1/helpers'
import { hasAttributeChange, withAttributeValues, updatedOperation } from '@/v2019C1/hooks/shared'
import { CONTROL_BLOCK_ATTRIBUTES_BY_TAG } from '@/v2019C1/hooks/shared/input-source.constants'

import type { DeleteCascade } from '../before-delete'
import type { CommitStepParams, CommitStepResult } from './commit-plan.types'
import type { Scl } from '@/v2019C1/config'
import type { DataflowContext } from '@/v2019C1/extensions/dataflow/query/dataflow-context.types'
import type {
	ControlBlockNode,
	IedNode,
	IedSection,
} from '@/v2019C1/extensions/dataflow/query/ied-section.types'
import type {
	RegistrationOperation,
	SupervisionOperation,
} from '@/v2019C1/extensions/dataflow/query/plan-subscription-bookkeeping.types'
import type { ParamRevNotRaised } from '@/v2019C1/extensions/dataflow/transaction/param-rev.types'

/** Stages the subscription bookkeeping for ExtRefs and publisher control blocks the transaction ended. */
export async function subscriptionBookkeeping({
	plan,
	writes,
}: CommitStepParams): Promise<CommitStepResult> {
	const operations = [...plan.operations, ...[...plan.staged.values()].flat()]
	if (!canEndSubscription({ operations })) return { operations: [] }
	plan.query.perf.start(SUBSCRIPTION_BOOKKEEPING_PERF_SPAN)
	try {
		return await bookkeepSubscriptions({ plan, writes, operations })
	} finally {
		plan.query.perf.stop(SUBSCRIPTION_BOOKKEEPING_PERF_SPAN)
	}
}

async function bookkeepSubscriptions({
	plan,
	writes,
	operations,
}: CommitStepParams & { operations: ReadonlyArray<Scl.Operation> }): Promise<CommitStepResult> {
	const snapshots = await readIedSectionSnapshots({ query: plan.query, operations })
	const before = createDataflowContext(plan.query, { iedSection: snapshots.before })
	const ending = endingTargets({ operations, ...snapshots })
	if (ending.length === 0) return { operations: [] }
	const bookkeeping = await planSubscriptionBookkeeping({ context: before, ending })
	const occupied = new Set(
		operations.flatMap((operation) => [
			operation.status === 'deleted' ? operation.oldRecord.id : operation.newRecord.id,
		]),
	)
	const section = await before.iedSection()
	const registrations = await registrationOperations({
		bookkeeping: bookkeeping.registrations,
		occupied,
		section,
	})
	const clearing = bookkeeping.supervisions.filter(({ val }) => !occupied.has(val.id))
	const values = await supervisionValues({
		ids: clearing.map(({ val }) => val.id),
		query: plan.query,
	})
	const deleted = [
		...registrations.deleted.map((record) => toTrackedRecord({ record: widen(record) })),
		...values,
	]
	const cascade: DeleteCascade = {
		gone: new Set(deleted.map((record) => record.id)),
		causeById: new Map(),
		deleted,
		within: [],
		cleared: [],
		fixedKept: [],
	}
	const deletions =
		deleted.length === 0
			? []
			: await buildCascadeOperations(plan.query, {
					cascade,
					deletedRoots: [],
					pending: writes.pending,
				})
	const revisions = await raisedRevisions({ context: before, clearing, operations, occupied })
	return {
		operations: [...deletions, ...registrations.cleared, ...revisions.operations],
		...(revisions.notRaised.length > 0
			? { state: { paramRevsNotRaised: revisions.notRaised } }
			: {}),
	}
}

// dialecte-allow duplicate-read: that one reads an IED against its replacement in an update; this plans the commit's own cleared supervisions
/**
 * The parameter revisions of the supervising logical nodes whose value the step clears and of their LN0, raised by what
 * `planParamRevs` decides (as `unsubscribe` raises them), as operations; what the transaction or an earlier step wrote
 * is left to it. The revisions not raised come back listed. It is the commit's own read (one plan for every supervision
 * cleared) and does not use the update engine's, which reads an IED against its replacement.
 */
async function raisedRevisions(params: {
	context: DataflowContext
	clearing: readonly SupervisionOperation[]
	operations: ReadonlyArray<Scl.Operation>
	occupied: ReadonlySet<string>
}): Promise<{ operations: Scl.Operation[]; notRaised: ParamRevNotRaised[] }> {
	const { context, clearing, operations, occupied } = params
	if (clearing.length === 0) return { operations: [], notRaised: [] }
	const { logicalNodes } = await context.iedSection()
	const cleared = new Set(clearing.map(({ ln }) => ln.id))
	// its own pending: what the transaction and the earlier steps created (a name plate data object, say) must be seen by the plan
	const pending = new Map(
		operations.flatMap((operation) =>
			operation.status === 'deleted'
				? []
				: [[operation.newRecord.id, operation.newRecord] as const],
		),
	)
	const { raises, notRaised } = await planParamRevs({
		context,
		logicalNodes: logicalNodes.filter((node) => cleared.has(node.record.id)),
		skip: occupied,
		deleted: new Set(
			operations.flatMap((operation) =>
				operation.status === 'deleted' ? [operation.oldRecord.id] : [],
			),
		),
		pending,
	})
	return { operations: paramRevOperations({ raises, pending }), notRaised }
}

function canEndSubscription(params: { operations: ReadonlyArray<Scl.Operation> }): boolean {
	return params.operations.some((operation) => {
		const record = operation.status === 'deleted' ? operation.oldRecord : operation.newRecord
		if (!record) return false
		if (record.tagName === 'ExtRef') {
			if (operation.status === 'deleted') return true
			if (operation.status === 'created') return false
			const oldUuid = readAttribute({
				record: operation.oldRecord,
				name: EXT_REF_CONTROL_BLOCK_PAIR.attribute.uuid,
				defaults: 'none',
			})
			const newUuid = readAttribute({
				record: operation.newRecord,
				name: EXT_REF_CONTROL_BLOCK_PAIR.attribute.uuid,
				defaults: 'none',
			})
			if (oldUuid || newUuid) return oldUuid !== newUuid
			return hasAttributeChange({
				oldRecord: operation.oldRecord,
				newRecord: operation.newRecord,
				names: CONTROL_BLOCK_ATTRIBUTES_BY_TAG.get('ExtRef') ?? [],
			})
		}
		return operation.status === 'deleted' && CONTROL_BLOCK_TAGS.includes(record.tagName)
	})
}

/** Only operation-touched inputs need a before/after binding comparison; deleted blocks end directly. */
function endingTargets(params: {
	operations: ReadonlyArray<Scl.Operation>
	before: IedSection
	after: IedSection
}): (IedNode<'ExtRef'> | ControlBlockNode)[] {
	const { operations, before, after } = params
	const ending: (IedNode<'ExtRef'> | ControlBlockNode)[] = []
	const touched = new Set(
		operations.flatMap((operation) => {
			const record = operation.status === 'deleted' ? operation.oldRecord : operation.newRecord
			return record.tagName === 'ExtRef' ? [record.id] : []
		}),
	)
	for (const id of touched) {
		const extRef = before.implementations.get(id)
		if (!isExtRefNode(extRef)) continue
		const beforeBlock = resolveControlBlockInSection({ extRef, iedSection: before })
		if (!beforeBlock) continue
		const afterExtRef = after.implementations.get(id)
		const afterBlock = isExtRefNode(afterExtRef)
			? resolveControlBlockInSection({ extRef: afterExtRef, iedSection: after })
			: undefined
		if (beforeBlock.record.id !== afterBlock?.record.id) ending.push(extRef)
	}
	for (const operation of operations) {
		if (operation.status !== 'deleted') continue
		const controlBlock = before.controlBlocks.get(operation.oldRecord.id)
		if (controlBlock) ending.push(controlBlock)
	}
	return ending
}

function isExtRefNode(node: IedNode<'ExtRef' | 'ExtCtrl'> | undefined): node is IedNode<'ExtRef'> {
	return node?.record.tagName === 'ExtRef'
}

async function registrationOperations(params: {
	bookkeeping: readonly RegistrationOperation[]
	occupied: ReadonlySet<string>
	section: IedSection
}): Promise<{
	deleted: Scl.RawRecord<Scl.ElementsOf>[]
	cleared: Scl.Operation[]
}> {
	const { bookkeeping, occupied, section } = params
	const registrations = new Map(
		[...section.controlBlocks.values()].flatMap((controlBlock) =>
			controlBlock.registrations.map((registration) => [
				registration.record.id,
				widen(registration.record as Scl.RawRecord<'IEDName' | 'ClientLN'>),
			]),
		),
	)
	const deleted: Scl.RawRecord<Scl.ElementsOf>[] = []
	const cleared: Scl.Operation[] = []
	for (const operation of bookkeeping) {
		if (occupied.has(operation.element.id)) continue
		const record = registrations.get(operation.element.id)
		if (!record) continue
		if (operation.effect === 'deleted') {
			deleted.push(record)
			continue
		}
		const attributes = withAttributeValues(
			record.attributes,
			operation.attributes.map((name) => ({ name, value: undefined })),
		)
		cleared.push(updatedOperation(widen(record), attributes))
	}
	return { deleted, cleared }
}

async function supervisionValues(params: {
	ids: readonly string[]
	query: CommitStepParams['plan']['query']
}): Promise<Scl.TrackedRecord<Scl.ElementsOf>[]> {
	const { ids, query } = params
	if (ids.length === 0) return []
	const records = await query.getRecords(
		[...new Set(ids)].map((id) => ({ tagName: 'Val', id }) as Scl.Ref<'Val'>),
	)
	return records.flatMap((record) => (record ? [widen(record)] : []))
}
