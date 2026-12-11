import { ANCESTORS } from '@/v2019C1/definition'
import { CONTROL_BLOCK_TAGS } from '@/v2019C1/extensions/dataflow/constants/control-blocks.constants'
import {
	SUPERVISION_KINDS,
	SUPERVISION_REFERENCE_ATTRIBUTE,
} from '@/v2019C1/extensions/dataflow/constants/supervision.constants'
import { planSubscriptionBookkeeping } from '@/v2019C1/extensions/dataflow/query/plan-subscription-bookkeeping'
import { CLIENT_LN_TAG } from '@/v2019C1/extensions/dataflow/query/plan-subscription-bookkeeping.constants'
import { allGroups } from '@/v2019C1/extensions/lifecycle/engine/diff'
import { SUPERVISION_LIMIT_REASONS } from '@/v2019C1/extensions/lifecycle/engine/supervision-admission.constants'
import { groupNodes } from '@/v2019C1/extensions/lifecycle/layers/ied/group-nodes'
import { ownIedName } from '@/v2019C1/extensions/reference/query/ied-tuple/own-ied-name'
import { readAttribute } from '@/v2019C1/helpers'
import { CLIENT_IED_ATTRIBUTE } from '@/v2019C1/hooks/shared/dataflow-writes.constants'
import { SOURCE_ATTRIBUTES_BY_TAG } from '@/v2019C1/hooks/shared/input-source.constants'

import type {
	EndingInput,
	HeldElement,
	PlacedNode,
	PlanIndex,
	ReadEngineeringLostParams,
	ReportReading,
} from './engineering-lost.types'
import type {
	LostEngineering,
	RegistrationEnd,
	SupervisionEnd,
} from './implementation-conflicts.types'
import type { Scl } from '@/v2019C1/config'
import type { DataflowContext } from '@/v2019C1/extensions/dataflow/query/dataflow-context.types'
import type {
	ControlBlockNode,
	IedNode,
	IedSection,
} from '@/v2019C1/extensions/dataflow/query/ied-section.types'
import type { SubscriptionBookkeeping } from '@/v2019C1/extensions/dataflow/query/plan-subscription-bookkeeping.types'
import type { SupervisionIndex } from '@/v2019C1/extensions/dataflow/query/supervisions.types'
import type { DiffNode, DiffReport } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SupervisionRefusal } from '@/v2019C1/extensions/lifecycle/engine/supervision-admission.types'
import type { AnyRawRecord } from '@dialecte/core'

/**
 * The system engineering of the project an IED update loses, read from its report as decided: the bound inputs of the
 * IED the newer file drops (by itself or with an element holding it), the inputs of other IEDs whose subscription to
 * it ends (its other-IED impacts on an input), the data set entries of the project it removes (naming deleted data, of
 * a data set the device fixes or past its maximum) and the supervision logical nodes the device refuses. Each restates
 * what the report decides, with the groups making it hold. With the inputs, the bookkeeping the commit then does: the
 * commit's own planner, called once over every input and control block that ends, gives the registrations it removes,
 * clears or leaves and the supervision values it clears; each is listed with the inputs of its control block and
 * subscriber IED, unless the apply itself writes or removes that very element. Reads: nothing when no input or control
 * block may end and nothing is refused; the IED section when one may; the supervisions when one does; the values of the
 * refused supervision logical nodes.
 */
export async function readEngineeringLost(
	params: ReadEngineeringLostParams,
): Promise<LostEngineering[]> {
	const { context, report } = params
	const tree = report.instances[0]?.tree
	if (!tree) return []
	const reading = readReport({ report, tree })
	const impacted = impactedInputsOf({ report })
	const inputs =
		reading.endsInputs || impacted.size > 0
			? await readEndingInputs({ context, reading, impacted, report })
			: []
	const supervised = await readSupervised({ context, refused: reading.refused })
	return [
		...inputs.filter((input) => input.kind === 'input-dropped'),
		...inputs.filter((input) => input.kind === 'subscription-lost'),
		...reading.entries,
		...reading.refused.map(function withSupervised(refused): LostEngineering {
			const value = supervised.get(refused.logicalNode.id)
			return value ? { ...refused, supervised: value } : refused
		}),
	]
}

/** What the report removes, writes and lists, from its tree and its groups: no read. */
function readReport(params: { report: DiffReport; tree: DiffNode }): ReportReading {
	const { report, tree } = params
	const groups = allGroups(report)
	// a node decided in a group of its own is that group's, not the one of a node holding it
	const apart = new Set(groups.flatMap((group) => [group.primary, ...group.companions]))
	const groupOf = new Map<string, string>()
	for (const group of groups)
		for (const node of groupNodes({ group, wanted: () => true, apart }))
			if (node.instanceRef?.id && !groupOf.has(node.instanceRef.id))
				groupOf.set(node.instanceRef.id, group.id)
	const sideEffects = groups.flatMap((group) =>
		(group.sideEffects ?? []).filter((sideEffect) => !sideEffect.kept),
	)
	const placed = placedNodesOf(tree)
	const removed = placed.filter(({ node }) => node.change === 'removed')
	const holders = new Set<string>(['ExtRef', ...ANCESTORS.ExtRef, ...CONTROL_BLOCK_TAGS])
	return {
		removed: new Set(removed.map(({ id }) => id)),
		deletedAside: new Set(
			sideEffects.flatMap((sideEffect) =>
				sideEffect.effect === 'deleted' ? [sideEffect.element.id] : [],
			),
		),
		written: new Set([
			...placed.filter(({ node }) => writesItself(node)).map(({ id }) => id),
			...sideEffects.flatMap((sideEffect) =>
				sideEffect.effect === 'cleared' ? [sideEffect.element.id] : [],
			),
		]),
		groupOf,
		entries: placed.flatMap(({ node, parent, id }) => {
			const entry = entryRemoved({ node, parent, id, groupOf })
			return entry ? [entry] : []
		}),
		refused: placed.flatMap(function refusedOf({ node, id }): ReportReading['refused'] {
			const reason = refusalOf(node)
			const groupId = groupOf.get(id)
			return reason && groupId
				? [
						{
							kind: 'supervision-removed',
							logicalNode: { tagName: 'LN', id },
							reason,
							groupIds: [groupId],
						},
					]
				: []
		}),
		endsInputs: removed.some(({ node }) => holders.has(node.tagName)),
	}
}

/** The nodes of a report's tree naming a project element, in document order, each with the node holding it. */
function placedNodesOf(tree: DiffNode): PlacedNode[] {
	const placed: PlacedNode[] = []
	const pending: { node: DiffNode; parent: DiffNode | undefined }[] = [
		{ node: tree, parent: undefined },
	]
	// depth first, children in order: each node is read once, nothing copied per level
	for (let next = pending.pop(); next; next = pending.pop()) {
		const { node, parent } = next
		const id = node.instanceRef?.id
		if (id) placed.push({ node, parent, id })
		for (const child of node.children.toReversed()) pending.push({ node: child, parent: node })
	}
	return placed
}

/** Whether the apply writes the node's own content: an attribute, its text, a type it names, its content or order. */
function writesItself(node: DiffNode): boolean {
	if (node.change === 'moved') return true
	if (node.change !== 'modified') return false
	return (
		(node.attributeChanges?.length ?? 0) > 0 ||
		(node.typeChanges?.length ?? 0) > 0 ||
		node.textChange !== undefined ||
		node.contentReplaced === true ||
		node.orderChange !== undefined
	)
}

/** A data set entry of the project the update removes, with the report's reason: none for any other node. */
function entryRemoved(params: {
	node: DiffNode
	parent: DiffNode | undefined
	id: string
	groupOf: ReadonlyMap<string, string>
}): Extract<LostEngineering, { kind: 'entry-removed' }> | undefined {
	const { node, parent, id, groupOf } = params
	const dataSetId = parent?.instanceRef?.id
	const groupId = groupOf.get(id)
	if (node.tagName !== 'FCDA' || parent?.tagName !== 'DataSet' || !dataSetId || !groupId)
		return undefined
	const reason =
		node.requiresDecision === 'names-deleted-data'
			? 'names-deleted-data'
			: node.change === 'removed' &&
				  (node.reason === 'data-set-fixed' || node.reason === 'data-set-over-max')
				? node.reason
				: undefined
	if (!reason) return undefined
	return {
		kind: 'entry-removed',
		entry: { tagName: 'FCDA', id },
		dataSet: { tagName: 'DataSet', id: dataSetId },
		reason,
		groupIds: [groupId],
	}
}

/** Why the device refuses a supervision logical node the update removes: none for any other node. */
function refusalOf(node: DiffNode): SupervisionRefusal | undefined {
	if (node.tagName !== 'LN' || node.change !== 'removed') return undefined
	return SUPERVISION_LIMIT_REASONS.find((reason) => reason === node.reason)
}

/**
 * The inputs of other IEDs whose subscription to the updated IED ends, each with its effect and every group bringing
 * it: the report's other-IED impacts on an input, not those left as they are.
 */
function impactedInputsOf(params: {
	report: DiffReport
}): ReadonlyMap<string, Extract<EndingInput['listed'], { kind: 'subscription-lost' }>> {
	const impacted = new Map<string, Extract<EndingInput['listed'], { kind: 'subscription-lost' }>>()
	for (const impact of params.report.otherIedImpacts ?? []) {
		if (impact.element.tagName !== 'ExtRef' || impact.kept || impact.effect === 'renamed') continue
		const held = impacted.get(impact.element.id)
		impacted.set(impact.element.id, {
			kind: 'subscription-lost',
			ied: impact.ied,
			effect: held?.effect === 'deleted' ? 'deleted' : impact.effect,
			groupIds: [...new Set([...(held?.groupIds ?? []), impact.groupId])],
		})
	}
	return impacted
}

/**
 * The inputs whose subscription ends, listed with the bookkeeping the commit does for them: the bound inputs the
 * update removes and the other IEDs' impacted inputs, in document order; the plan made once over them and the control
 * blocks the update removes, not at all when none ends.
 */
async function readEndingInputs(params: {
	context: DataflowContext
	reading: ReportReading
	impacted: ReadonlyMap<string, Extract<EndingInput['listed'], { kind: 'subscription-lost' }>>
	report: DiffReport
}): Promise<LostEngineering[]> {
	const { context, reading, impacted, report } = params
	const section = await context.iedSection()
	// what the update removes: an element a side effect deletes (an own input or control block) is not looked at, as
	// such a deletion is the clearing of an input the update does not drop (a known limit)
	function removedHere(node: IedNode): boolean {
		return [node.record, ...node.ancestry].some((record) => reading.removed.has(record.id))
	}
	const inputs = section.extRefs.flatMap(function endingOf(node): EndingInput[] {
		const lost = impacted.get(node.record.id)
		if (lost) return [{ node, listed: lost }]
		if (!removedHere(node) || !isBound(node.record)) return []
		// the nearest removed element: the input itself, else the element holding it the update removes
		const groupId = [node.record, ...node.ancestry.toReversed()]
			.map(function removingGroupOf(record) {
				return reading.removed.has(record.id) ? reading.groupOf.get(record.id) : undefined
			})
			.find((found) => found !== undefined)
		return [{ node, listed: { kind: 'input-dropped', groupIds: groupId ? [groupId] : [] } }]
	})
	const blocks = [...section.controlBlocks.values()].filter(removedHere)
	if (inputs.length === 0 && blocks.length === 0) return []
	const ending = [...inputs.map((input) => input.node), ...blocks]
	const planned = await planSubscriptionBookkeeping({ context, ending })
	const plan = indexPlan({ plan: planned, section })
	const byControlBlock = await context.extRefsByControlBlock()
	const supervisionIndex = await context.supervisionIndex()
	const blockOf = new Map(
		[...byControlBlock].flatMap(([blockId, extRefs]) =>
			extRefs.map((extRef): [string, string] => [extRef.record.id, blockId]),
		),
	)
	// the inputs of one subscriber IED on one control block share their bookkeeping
	function keyOf(input: EndingInput): string | undefined {
		const blockId = blockOf.get(input.node.record.id)
		return blockId ? `${blockId}\u0000${input.node.ied.id}` : undefined
	}
	const groupOrder = new Map(allGroups(report).map((group, position) => [group.id, position]))
	const groupsByKey = new Map<string, string[]>()
	for (const input of inputs) {
		const key = keyOf(input)
		if (key) groupsByKey.set(key, [...(groupsByKey.get(key) ?? []), ...input.listed.groupIds])
	}
	return inputs.map(function listed(input): LostEngineering {
		const key = keyOf(input)
		const blockId = blockOf.get(input.node.record.id)
		const controlBlock = blockId ? section.controlBlocks.get(blockId) : undefined
		const groupIds = [...new Set(key ? (groupsByKey.get(key) ?? []) : input.listed.groupIds)].sort(
			(groupId, other) => (groupOrder.get(groupId) ?? 0) - (groupOrder.get(other) ?? 0),
		)
		const bookkeeping = controlBlock
			? bookkeepingOf({ controlBlock, input: input.node, plan, supervisionIndex, reading })
			: { registrations: [], supervisions: [] }
		const extRef: Scl.Ref<'ExtRef'> = { tagName: 'ExtRef', id: input.node.record.id }
		return input.listed.kind === 'input-dropped'
			? { kind: 'input-dropped', input: extRef, groupIds, ...bookkeeping }
			: { ...input.listed, input: extRef, groupIds, ...bookkeeping }
	})
}

/** The plan, by element id: each planned registration's effect, each kept one's reason, the values cleared. */
function indexPlan(params: { plan: SubscriptionBookkeeping; section: IedSection }): PlanIndex {
	const { plan, section } = params
	return {
		effects: new Map(
			plan.registrations.map((operation) => [operation.element.id, operation.effect]),
		),
		kept: new Map(plan.kept.map((left) => [left.element.id, left.why])),
		values: new Set(plan.supervisions.map(({ val }) => val.id)),
		logicalNodes: new Map(section.logicalNodes.map((node) => [node.record.id, node])),
	}
}

/** Whether an input names a source: one of its source attributes holds a value. */
function isBound(record: AnyRawRecord): boolean {
	return (SOURCE_ATTRIBUTES_BY_TAG.get(record.tagName) ?? []).some((name) =>
		Boolean(readAttribute({ record, name, defaults: 'none' })),
	)
}

/**
 * The bookkeeping of one control block and one subscriber IED, as planned: the block's registrations naming the
 * subscriber that the plan removes, clears or leaves, and the subscriber's supervision value of the block it clears;
 * the ones the apply itself writes or removes are the apply's, not listed.
 */
function bookkeepingOf(params: {
	controlBlock: ControlBlockNode
	input: IedNode<'ExtRef'>
	plan: PlanIndex
	supervisionIndex: SupervisionIndex
	reading: ReportReading
}): { registrations: RegistrationEnd[]; supervisions: SupervisionEnd[] } {
	const { controlBlock, input, plan, supervisionIndex, reading } = params
	const subscriber = ownIedName({ ancestry: input.ancestry })
	const publisher = ownIedName({ ancestry: controlBlock.ancestry }) ?? ''
	const registrations = controlBlock.registrations.flatMap(
		function endOf(registration): RegistrationEnd[] {
			if (subscriber === undefined || namedIedOf(registration) !== subscriber) return []
			const held = {
				id: registration.record.id,
				holderIds: registration.ancestry.map(({ id }) => id),
			}
			if (isOccupied({ held, reading })) return []
			const element: Scl.Ref<'IEDName' | 'ClientLN'> =
				registration.record.tagName === CLIENT_LN_TAG
					? { tagName: 'ClientLN', id: registration.record.id }
					: { tagName: 'IEDName', id: registration.record.id }
			const effect = plan.effects.get(element.id)
			if (effect) return [{ element, ied: publisher, effect }]
			const why = plan.kept.get(element.id)
			return why ? [{ element, ied: publisher, leftAsIs: why }] : []
		},
	)
	const supervision = supervisionIndex.supervisionOf({ controlBlock, subscriber: input.ied })
	const planned = supervision && plan.values.has(supervision.val.id) ? supervision : undefined
	const logicalNode = planned ? plan.logicalNodes.get(planned.ln.id) : undefined
	const held: HeldElement | undefined = planned
		? {
				id: planned.val.id,
				holderIds: [
					...(logicalNode?.ancestry.map(({ id }) => id) ?? []),
					planned.ln.id,
					planned.doi.id,
					planned.dai.id,
				],
			}
		: undefined
	const supervisions: SupervisionEnd[] =
		planned && held && !isOccupied({ held, reading })
			? [{ logicalNode: planned.ln, value: planned.val }]
			: []
	return { registrations, supervisions }
}

/** The name of the IED a registration names: an `IEDName`'s text, a `ClientLN`'s `iedName`. */
function namedIedOf(registration: ControlBlockNode['registrations'][number]): string | undefined {
	const { record } = registration
	if (record.tagName === CLIENT_LN_TAG)
		return readAttribute({ record, name: CLIENT_IED_ATTRIBUTE, defaults: 'none' }) || undefined
	return record.value || undefined
}

/**
 * Whether the apply itself writes or removes an element the bookkeeping would: removed with one holding it (by the
 * update or a side effect), or its own content written. Judged element by element, as the commit does: a write to the
 * logical node or control block holding it leaves it the bookkeeping's.
 */
function isOccupied(params: { held: HeldElement; reading: ReportReading }): boolean {
	const { held, reading } = params
	if (reading.written.has(held.id)) return true
	return [held.id, ...held.holderIds].some(
		(id) => reading.removed.has(id) || reading.deletedAside.has(id),
	)
}

/**
 * The control block reference the `setSrcRef` of each refused supervision logical node holds, by its id: one read of
 * what they hold, the value under `setSrcRef` under the supervising data object only.
 */
async function readSupervised(params: {
	context: DataflowContext
	refused: ReportReading['refused']
}): Promise<ReadonlyMap<string, string>> {
	const { context, refused } = params
	if (refused.length === 0) return new Map()
	const logicalNodes = refused.map((entry) => entry.logicalNode)
	const below = await context.query.findDescendantsOfEach(logicalNodes, {
		collect: ['DOI', 'DAI', 'Val'],
	})
	const dataObjects = new Set(SUPERVISION_KINDS.map((kind) => kind.dataObject))
	return new Map(
		logicalNodes.flatMap(function supervisedOf(logicalNode, position): [string, string][] {
			const held = below[position]
			const doiIds = new Set(
				(held?.DOI ?? [])
					.filter(function isSupervising(doi) {
						return (
							doi.parent?.id === logicalNode.id &&
							dataObjects.has(readAttribute({ record: doi, name: 'name', defaults: 'none' }))
						)
					})
					.map((doi) => doi.id),
			)
			const daiIds = new Set(
				(held?.DAI ?? [])
					.filter(function isReference(dai) {
						return (
							doiIds.has(dai.parent?.id ?? '') &&
							readAttribute({ record: dai, name: 'name', defaults: 'none' }) ===
								SUPERVISION_REFERENCE_ATTRIBUTE
						)
					})
					.map((dai) => dai.id),
			)
			const value = (held?.Val ?? []).find((val) => daiIds.has(val.parent?.id ?? '') && val.value)
			return value ? [[logicalNode.id, value.value]] : []
		}),
	)
}
