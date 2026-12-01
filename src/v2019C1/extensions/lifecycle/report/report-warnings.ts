import { REFERENCE_UUIDS_BY_TAG } from '@/v2019C1/extensions/reference/constants/reference-uuids.constants'

import type {
	DecisionGroup,
	DiffNode,
	DiffReport,
	ReportWarning,
} from '@/v2019C1/extensions/lifecycle/engine/diff.types'

/**
 * What the report did that the consumer should know of, read from its nodes: each reference paired by name, each
 * element paired in order among identical ones, each paired by key (once for all, `keys-paired`, in an IED update started
 * from the IED the consumer names), and each control block whose revision a data set
 * change cannot raise, once, wherever the report lists it (an instance's tree, a group's primary or companions); and
 * each satellite an
 * application's role refers to that its placement does not place; and each reference of what a placement places naming
 * what it does not place, once.
 */
export function collectReportWarnings(report: DiffReport): ReportWarning[] {
	const warnings = new Map<string, ReportWarning>()
	const twins = new Map<string, ReportWarning>()
	const byKey = new Map<string, ReportWarning>()
	const notRaised = new Map<string, ReportWarning>()
	const keysPaired = { ids: new Set<string>(), twins: new Map<string, DiffNode['instanceRef']>() }
	const pending: { node: DiffNode; startedFrom: boolean }[] = []
	for (const instance of report.instances) {
		const startedFrom = instance.correlation === 'started-from'
		for (const node of [instance.tree, ...instance.groups.flatMap(groupNodes)])
			pending.push({ node, startedFrom })
	}
	while (pending.length > 0) {
		const { node, startedFrom } = pending.pop() as { node: DiffNode; startedFrom: boolean }
		pending.push(...node.children.map((child) => ({ node: child, startedFrom })))
		for (const warning of notRaisedWarnings(node)) {
			const blockId = warning.reference.id
			if (blockId && !notRaised.has(blockId)) notRaised.set(blockId, warning)
		}
		const id = node.instanceRef?.id
		if (!node.instanceRef || !id) continue
		if (node.pairedByName && !warnings.has(id)) {
			warnings.set(id, {
				code: 'reference-paired-by-name',
				reference: node.instanceRef,
				...(node.sourceRef ? { source: node.sourceRef } : {}),
				lineage: node.pairedByName,
			})
		}
		for (const unresolved of node.retargetUnresolved ?? []) {
			const key = `${id}|${unresolved.attribute}`
			if (!warnings.has(key)) {
				warnings.set(key, {
					code: 'reference-retarget-unresolved',
					reference: node.instanceRef,
					...unresolved,
				})
			}
		}
		// an update started from the IED the consumer names pairs every element by key: told once, below
		if (startedFrom && node.pairedByKey !== undefined) {
			keysPaired.ids.add(id)
			if (node.pairedAmongTwins) keysPaired.twins.set(id, node.instanceRef)
			continue
		}
		if (node.pairedByKey !== undefined && !byKey.has(id)) {
			byKey.set(id, {
				code: 'element-paired-by-key',
				reference: node.instanceRef,
				...(node.sourceRef ? { source: node.sourceRef } : {}),
				key: node.pairedByKey,
			})
		}
		if (node.pairedAmongTwins && !twins.has(id)) {
			twins.set(id, {
				code: REFERENCE_UUIDS_BY_TAG.has(node.tagName)
					? 'identical-references-paired-in-order'
					: 'identical-elements-paired-in-order',
				reference: node.instanceRef,
				...(node.sourceRef ? { source: node.sourceRef } : {}),
			})
		}
	}
	const notPlaced: ReportWarning[] = report.instances.flatMap(function notPlacedOf(instance) {
		return (instance.satellitesNotPlaced ?? []).map(function warnOf(source): ReportWarning {
			return { code: 'satellite-not-placed', source }
		})
	})
	return [
		...warnings.values(),
		...twins.values(),
		...byKey.values(),
		...keysPairedWarning(keysPaired),
		...notRaised.values(),
		...notPlaced,
		...referencesNotPlacedOf(report),
	]
}

/** The one warning of the key pairings of an update started from the IED the consumer names; none when none paired. */
function keysPairedWarning(params: {
	ids: ReadonlySet<string>
	twins: ReadonlyMap<string, DiffNode['instanceRef']>
}): ReportWarning[] {
	if (params.ids.size === 0) return []
	const twins = [...params.twins.values()].filter((ref) => ref !== undefined)
	return [{ code: 'keys-paired', count: params.ids.size, twins }]
}

/** The nodes a group lists: its primary and its companions. */
function groupNodes(group: DecisionGroup): DiffNode[] {
	return [group.primary, ...group.companions]
}

/** Each reference of what a placement places naming what it does not place, once. */
function referencesNotPlacedOf(report: DiffReport): ReportWarning[] {
	// a reference met by several passes (the frame and its diff, a function and its instance's) is told of once
	const referencesNotPlaced = new Map<string, ReportWarning>()
	for (const instance of report.instances) {
		for (const outside of instance.referencesNotPlaced ?? []) {
			if (!referencesNotPlaced.has(outside.reference.id))
				referencesNotPlaced.set(outside.reference.id, { code: 'reference-not-placed', ...outside })
		}
	}
	return [...referencesNotPlaced.values()]
}

/** The control blocks a data set change on this node cannot raise, as warnings. */
function notRaisedWarnings(
	node: DiffNode,
): Extract<ReportWarning, { code: 'conf-rev-not-raised' }>[] {
	return (node.confRevNotRaised ?? []).map(({ controlBlock, value, refusal }) => ({
		code: 'conf-rev-not-raised',
		reference: controlBlock,
		value,
		refusal,
	}))
}

/** Whether a node, or one below it, is a reference paired by name: what the report lists even when nothing changed. */
export function holdsPairingByName(node: DiffNode): boolean {
	return node.pairedByName !== undefined || node.children.some(holdsPairingByName)
}
