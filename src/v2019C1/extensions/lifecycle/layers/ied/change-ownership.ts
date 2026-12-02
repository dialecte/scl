import {
	COMMUNICATION_TAGS,
	CONTROL_BLOCK_TAGS,
	DATA_SET_TAGS,
	IED_TOOL_FILE_TYPES,
	REGISTRATION_TAGS,
} from './change-ownership.constants'
import { groupNodes } from './group-nodes'
import { readSubscriptionsTo, renames } from './other-ied-impacts'

import { toRef } from '@dialecte/core/helpers'

import { UNALLOCATED_IED_NAME } from '@/v2019C1/constants/naming'
import {
	CHANGE_OWNERS,
	IED_TOOL_RESTRICTIONS,
} from '@/v2019C1/extensions/lifecycle/engine/change-ownership.constants'
import { allGroups } from '@/v2019C1/extensions/lifecycle/engine/diff'
import { readAttribute } from '@/v2019C1/helpers'
import { SOURCE_ATTRIBUTES_BY_TAG } from '@/v2019C1/hooks/shared/input-source.constants'

import type {
	ClassifyNodeParams,
	InstanceSection,
	MarkChangeOwnershipParams,
	OwnershipContext,
	OwnershipDraft,
} from './change-ownership.types'
import type { Config, Scl } from '@/v2019C1/config'
import type {
	ChangeOwner,
	ChangeOwnership,
	IedToolRestriction,
} from '@/v2019C1/extensions/lifecycle/engine/change-ownership.types'
import type {
	DecisionGroup,
	DiffNode,
	ReportInstance,
} from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type * as Core from '@dialecte/core'
import type { AnyRawRecord, AnyTreeRecord } from '@dialecte/core'

/**
 * Say, on each changed node and each group of an IED update's report, which tool owns the change (`ownership.owners`)
 * and, for the file of an IED's own tool, what of it that tool may not change (`ownership.iedToolMayNot`). Information
 * only: no decision, suggestion or policy reads it. Read from the document, not from the tag alone: whether a data
 * set, a control block or a removal concerns another IED, a client or the substation section is the context's. Reads:
 * the updated IED's tree, the inputs of other IEDs once, the records of the inputs the report lists.
 */
export async function markChangeOwnership(
	query: Core.Query<Config>,
	params: MarkChangeOwnershipParams,
): Promise<void> {
	const { report, sourceQuery, fileType } = params
	const instanceRef = report.instances[0]?.rootRef
	if (!instanceRef || instanceRef.tagName !== 'IED') return
	const tree = await query.any.getTree(instanceRef as Scl.Ref<'IED'>)
	if (!tree) return
	const roots = new Set(allGroups(report).flatMap((group) => [group.primary, ...group.companions]))
	const context = await readOwnershipContext(query, { report, sourceQuery, tree, roots })
	const showRestrictions = IED_TOOL_FILE_TYPES.has(fileType)
	for (const instance of report.instances) {
		const parents = parentsOf({ root: instance.tree })
		const section = sectionOf({ instance })
		for (const group of instance.groups) {
			const nodes = changedNodesOf({ group, roots })
			// a group that changes no node of its own (a kept one) says nothing: no owner to name
			if (nodes.length === 0) continue
			const drafts = nodes.map((node) => classifyNode({ node, section, context, parents, group }))
			for (const [position, node] of nodes.entries())
				node.ownership = ownershipOf({ drafts: [drafts[position]!], showRestrictions })
			group.ownership = ownershipOf({ drafts, showRestrictions })
		}
	}
}

/** What the update's context says, read once: subscriptions, registrations, who refers to what a group removes. */
async function readOwnershipContext(
	query: Core.Query<Config>,
	params: Pick<MarkChangeOwnershipParams, 'report' | 'sourceQuery'> & {
		tree: AnyTreeRecord
		roots: ReadonlySet<DiffNode>
	},
): Promise<OwnershipContext> {
	const { report, sourceQuery, tree, roots } = params
	const nodes = flatten(tree)
	const iedName = readAttribute({ record: tree, name: 'name', defaults: 'none' })
	const subscriptions = await readSubscriptionsTo(query, { instance: tree })
	const subscribedEntries = new Set(subscriptions.flatMap((subscription) => subscription.entryIds))
	const registered = nodes.filter(
		(record) => CONTROL_BLOCK_TAGS.has(record.tagName) && namesAnotherIed({ record, iedName }),
	)
	// a data set is used when an entry of it is subscribed to, or a control block another IED is a client of sends it;
	// a control block names a data set of its own logical node, so a name counts there only
	const parents = parentIdsOf({ root: tree })
	const usedDataSetKeys = new Set([
		...registered.flatMap((record) => dataSetKeysOf({ record, parents })),
		...nodes.flatMap((record) =>
			record.tagName === 'DataSet' && hasSubscribedEntry({ record, subscribedEntries })
				? [
						scopedName({
							record,
							name: readAttribute({ record, name: 'name', defaults: 'none' }),
							parents,
						}),
					]
				: [],
		),
	])
	const registeredIds = new Set(registered.map((record) => record.id))
	const usedDataSets = new Set(
		nodes.flatMap((record) =>
			record.tagName === 'DataSet' &&
			usedDataSetKeys.has(
				scopedName({
					record,
					name: readAttribute({ record, name: 'name', defaults: 'none' }),
					parents,
				}),
			)
				? [record.id]
				: [],
		),
	)
	const usedControlBlocks = new Set(
		nodes.flatMap((record) =>
			CONTROL_BLOCK_TAGS.has(record.tagName) &&
			(registeredIds.has(record.id) ||
				dataSetKeysOf({ record, parents }).some((key) => usedDataSetKeys.has(key)))
				? [record.id]
				: [],
		),
	)
	const inside = new Set(nodes.map((record) => record.id))
	return {
		subscribedEntries,
		usedDataSets,
		usedControlBlocks,
		referencedGroups: referencedGroupsOf({ report, inside }),
		records: await readNodeRecords({ query, sourceQuery, report, nodes, roots }),
	}
}

/** The groups whose removal another IED (an input, a client) or the substation section (an LNode) refers to. */
function referencedGroupsOf(params: {
	report: MarkChangeOwnershipParams['report']
	inside: ReadonlySet<string>
}): ReadonlySet<string> {
	const { report, inside } = params
	const impacted = new Set(
		(report.otherIedImpacts ?? []).flatMap((impact) =>
			impact.effect === 'renamed' ? [] : [impact.groupId],
		),
	)
	return new Set(
		allGroups(report).flatMap((group) =>
			impacted.has(group.id) ||
			group.requiresDecision === 'unbinds-another-ied' ||
			(group.sideEffects ?? []).some(
				(effect) => effect.element.tagName === 'LNode' && !inside.has(effect.element.id),
			)
				? [group.id]
				: [],
		),
	)
}

/**
 * The records the nodes name: the updated IED's from its tree, the inputs the report lists from where they are (the
 * source for one added, the project otherwise), each read once.
 */
async function readNodeRecords(params: {
	query: Core.Query<Config>
	sourceQuery: Core.Query<Config>
	report: MarkChangeOwnershipParams['report']
	nodes: readonly AnyTreeRecord[]
	roots: ReadonlySet<DiffNode>
}): Promise<ReadonlyMap<string, AnyRawRecord>> {
	const { query, sourceQuery, report, nodes, roots } = params
	const records = new Map<string, AnyRawRecord>(nodes.map((record) => [record.id, record]))
	const inputs = report.instances
		.flatMap((instance) => instance.groups)
		.flatMap((group) => changedNodesOf({ group, roots }))
		.filter((node) => SOURCE_ATTRIBUTES_BY_TAG.has(node.tagName))
	const added = inputs.flatMap((node) => (node.change === 'added' && node.sourceRef ? [node] : []))
	const held = inputs.flatMap((node) =>
		node.change !== 'added' && node.instanceRef && !records.has(node.instanceRef.id ?? '')
			? [node]
			: [],
	)
	const fromSource = await sourceQuery.any.getRecords(
		added.map((node) => toRef(node.sourceRef!) as Scl.Ref<Scl.ElementsOf>),
	)
	const fromProject = await query.any.getRecords(
		held.map((node) => toRef(node.instanceRef!) as Scl.Ref<Scl.ElementsOf>),
	)
	for (const record of [...fromSource, ...fromProject])
		if (record) records.set(record.id, record as AnyRawRecord)
	return records
}

/** The id of each record's parent, for a tree. */
function parentIdsOf(params: { root: AnyTreeRecord }): ReadonlyMap<string, string> {
	const parents = new Map<string, string>()
	for (const record of flatten(params.root))
		for (const child of record.tree) parents.set(child.id, record.id)
	return parents
}

/** A name of a data set, told with the logical node it lives in: names are unique within their level only. */
function scopedName(params: {
	record: AnyTreeRecord
	name: string
	parents: ReadonlyMap<string, string>
}): string {
	const { record, name, parents } = params
	return `${parents.get(record.id) ?? ''}/${name}`
}

/** The data set a control block sends, as scoped names; none when it names none. */
function dataSetKeysOf(params: {
	record: AnyTreeRecord
	parents: ReadonlyMap<string, string>
}): string[] {
	const { record, parents } = params
	const name = readAttribute({ record, name: 'datSet', defaults: 'none' })
	return name ? [scopedName({ record, name, parents })] : []
}

/** Whether a data set holds an entry another IED subscribes to. */
function hasSubscribedEntry(params: {
	record: AnyTreeRecord
	subscribedEntries: ReadonlySet<string>
}): boolean {
	return params.record.tree.some((entry) => params.subscribedEntries.has(entry.id))
}

/** Whether a control block allocates a client of another IED (`ClientLN`, `IEDName`). */
function namesAnotherIed(params: { record: AnyTreeRecord; iedName: string }): boolean {
	const { record, iedName } = params
	return flatten(record).some(function names(node) {
		const named =
			node.tagName === 'IEDName'
				? node.value
				: node.tagName === 'ClientLN'
					? readAttribute({ record: node, name: 'iedName', defaults: 'none' })
					: undefined
		return !!named && named !== iedName && named !== UNALLOCATED_IED_NAME
	})
}

/** The owners and limits of one changed node, by what it is and by what the context says of it. */
function classifyNode(params: ClassifyNodeParams): OwnershipDraft {
	const { node, section, context, parents, group } = params
	const base = baseDraft({ node, section, context, parents })
	const record = context.records.get(node.instanceRef?.id ?? '')
	const renamed =
		(record && renames({ record, node })) ||
		(node.tagName === 'IED' && !!node.attributeChanges?.some((change) => change.name === 'name'))
	const removal = node.change === 'removed' || node.change === 'target-only'
	const referenced = base.dataModel && removal && context.referencedGroups.has(group.id)
	return {
		owners: node.tagName === 'IED' && renamed ? [...base.owners, 'system-tool'] : base.owners,
		restrictions: [
			...base.restrictions,
			...(renamed ? ['name' as const] : []),
			...(referenced ? ['referenced-data' as const] : []),
		],
		dataModel: base.dataModel,
	}
}

/** The owner of a node by its tag and place: the table's rows. */
function baseDraft(params: Omit<ClassifyNodeParams, 'group'>): OwnershipDraft {
	const { node, section, context, parents } = params
	function system(restrictions: readonly IedToolRestriction[] = []): OwnershipDraft {
		return { owners: ['system-tool'], restrictions, dataModel: false }
	}
	if (section === 'communication') return system(['communication'])
	if (section === 'process') return system()
	if (COMMUNICATION_TAGS.has(node.tagName)) return system(['communication'])
	if (REGISTRATION_TAGS.has(node.tagName)) return system(['data-flow'])
	if (node.tagName === 'LNode') return system()
	if (SOURCE_ATTRIBUTES_BY_TAG.has(node.tagName)) return inputDraft({ node, context })
	if (usedByAnotherIed({ node, context, parents }))
		return { owners: ['system-tool'], restrictions: ['used-by-another-ied'], dataModel: true }
	return { owners: ['ied-tool'], restrictions: [], dataModel: true }
}

/**
 * An input or output: the binding to a source is the system tool's data flow, the internal address and the expected
 * data the IED tool's. A node changing both says both; one added or removed, by what it holds.
 */
function inputDraft(params: { node: DiffNode; context: OwnershipContext }): OwnershipDraft {
	const { node, context } = params
	const binding = SOURCE_ATTRIBUTES_BY_TAG.get(node.tagName) ?? []
	const flowing: OwnershipDraft = {
		owners: ['system-tool'],
		restrictions: ['data-flow'],
		dataModel: false,
	}
	if (node.change === 'modified') {
		const names = node.attributeChanges?.map((change) => change.name) ?? []
		const binds = names.some((name) => binding.includes(name))
		const others = names.some((name) => !binding.includes(name))
		if (binds && others) return { ...flowing, owners: ['ied-tool', 'system-tool'] }
		return binds ? flowing : { owners: ['ied-tool'], restrictions: [], dataModel: false }
	}
	const record = context.records.get((node.instanceRef ?? node.sourceRef)?.id ?? '')
	function holds(name: string): boolean {
		return !!record?.attributes.some(
			(attribute) => attribute.name === name && attribute.value !== '',
		)
	}
	if (!holds('intAddr')) return flowing
	return binding.some(holds)
		? { ...flowing, owners: ['ied-tool', 'system-tool'] }
		: { owners: ['ied-tool'], restrictions: [], dataModel: false }
}

/** Whether the node is, or sits in, a data set with an entry another IED subscribes to, or such a control block. */
function usedByAnotherIed(params: {
	node: DiffNode
	context: OwnershipContext
	parents: ReadonlyMap<DiffNode, DiffNode>
}): boolean {
	const { context, parents } = params
	for (let node: DiffNode | undefined = params.node; node; node = parents.get(node)) {
		const id = node.instanceRef?.id ?? ''
		if (
			DATA_SET_TAGS.has(node.tagName) &&
			(context.usedDataSets.has(id) || context.subscribedEntries.has(id))
		)
			return true
		if (CONTROL_BLOCK_TAGS.has(node.tagName) && context.usedControlBlocks.has(id)) return true
	}
	return false
}

/** The owners and limits of drafts together, in the fixed order; the limits only when the file's type tells them. */
function ownershipOf(params: {
	drafts: readonly OwnershipDraft[]
	showRestrictions: boolean
}): ChangeOwnership {
	const { drafts, showRestrictions } = params
	const owners = new Set<ChangeOwner>(drafts.flatMap((draft) => draft.owners))
	const restrictions = new Set<IedToolRestriction>(drafts.flatMap((draft) => draft.restrictions))
	const iedToolMayNot = IED_TOOL_RESTRICTIONS.filter((restriction) => restrictions.has(restriction))
	return {
		owners: CHANGE_OWNERS.filter((owner) => owners.has(owner)),
		...(showRestrictions && iedToolMayNot.length > 0 ? { iedToolMayNot } : {}),
	}
}

/** What the root of an instance is: the IED, the Communication section, or the process side. */
function sectionOf(params: { instance: ReportInstance }): InstanceSection {
	const tagName = params.instance.rootRef?.tagName
	if (tagName === 'IED') return 'ied'
	return tagName === 'Communication' ? 'communication' : 'process'
}

/** What a group changes: its changed nodes, leaving the ones decided in a group of their own (`roots`). */
function changedNodesOf(params: {
	group: DecisionGroup
	roots: ReadonlySet<DiffNode>
}): DiffNode[] {
	return groupNodes({
		group: params.group,
		wanted: (node) => node.change !== 'unchanged',
		apart: params.roots,
	})
}

/** Each node of a tree with the node above it. */
function parentsOf(params: { root: DiffNode }): Map<DiffNode, DiffNode> {
	const parents = new Map<DiffNode, DiffNode>()
	function visit(node: DiffNode): void {
		for (const child of node.children) {
			parents.set(child, node)
			visit(child)
		}
	}
	visit(params.root)
	return parents
}

/** A tree's nodes, the root first. */
function flatten(node: AnyTreeRecord): AnyTreeRecord[] {
	return [node, ...node.tree.flatMap(flatten)]
}
