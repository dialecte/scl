import { toRef } from '@dialecte/core/helpers'

import { collectUuids, indexByMatchKey } from '@/v2019C1/extensions/lifecycle/engine/match-key'
import { pairByKeyOnLineageMiss } from '@/v2019C1/extensions/lifecycle/engine/pair-by-key'
import { readAttribute } from '@/v2019C1/helpers'

import type {
	PlanSystemRenumberingParams,
	ReadSystemRenumberingParams,
	SystemRenumbering,
	WithSystemRenumberingParams,
	WriteSystemRenumberingParams,
} from './renumber-system-elements.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { DiffNode, ReportInstance } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type * as Core from '@dialecte/core'
import type { AnyTreeRecord } from '@dialecte/core'

/**
 * The logical nodes the system tool made in an IED an update starts from that give way to the source's logical node of
 * their key: the system tool chose their instance number, the device file names its own, so the project's takes the
 * next free `inst` of its prefix and class in its logical device (free in the project and in the source). Read from
 * both trees as held, before anything is written, by the key pass the update's walk runs: the report and the apply read
 * the same.
 */
export async function readSystemRenumbering(
	reader: Core.Query<Config> | Core.Transaction<Config>,
	params: ReadSystemRenumberingParams,
): Promise<SystemRenumbering[]> {
	const { sourceQuery, iedRef, instanceRef, matchKey } = params
	const sourceTree = await sourceQuery.any.getTree(iedRef)
	const instanceTree = await reader.any.getTree(instanceRef)
	if (!sourceTree || !instanceTree) return []
	if (params.displaced)
		return planSystemRenumbering({ sourceTree, instanceTree, displaced: params.displaced })
	const index = new Map<string, AnyTreeRecord>()
	await indexByMatchKey(reader, { node: instanceTree, index, matchKey })
	const sourceUuids = new Set<string>()
	await collectUuids(sourceQuery, { node: sourceTree, out: sourceUuids })
	const { displaced } = pairByKeyOnLineageMiss({
		sourceTree,
		instanceTree,
		index,
		sourceUuids,
		matchKey,
		systemElementsPair: false,
	})
	return planSystemRenumbering({ sourceTree, instanceTree, displaced })
}

/** The renumberings of the displaced logical nodes, each the next free `inst` of its prefix and class. Pure. */
export function planSystemRenumbering(params: PlanSystemRenumberingParams): SystemRenumbering[] {
	const sources = withParents(params.sourceTree)
	const instances = withParents(params.instanceTree)
	const taken = new Map<string, Set<number>>()
	return [...params.displaced].flatMap(function renumber([
		sourceId,
		instanceId,
	]): SystemRenumbering[] {
		const instance = instances.get(instanceId)
		const source = sources.get(sourceId)
		if (
			instance?.node.tagName !== ('LN' satisfies Scl.ElementsOf) ||
			!instance.parent ||
			!source?.parent
		)
			return []
		const slot = `${instance.parent.id}|${lnSlot(instance.node)}`
		const used =
			taken.get(slot) ??
			usedInsts({ node: instance.node, devices: [instance.parent, source.parent] })
		const to = Math.max(0, ...used) + 1
		taken.set(slot, new Set([...used, to]))
		return [
			{
				instance: toRef(instance.node) as Scl.Ref<'LN'>,
				sourceId,
				from: readAttribute({
					record: instance.node,
					name: 'inst' satisfies Scl.AttributesOf<'LN'>,
					defaults: 'optional',
				}),
				to: String(to),
			},
		]
	})
}

/**
 * The report instance with each renumbering listed in the group of the source logical node it gives way to: the
 * project's node, modified (`inst` from, to), `givesWayTo` the source node; the project node's own group (it was listed
 * as the project's own) is no longer one.
 */
export function withSystemRenumbering(params: WithSystemRenumberingParams): ReportInstance {
	const { reportInstance, renumberings } = params
	if (renumberings.length === 0) return reportInstance
	const renumbered = new Set(renumberings.map(({ instance }) => instance.id))
	const groups = reportInstance.groups
		.filter((group) => !renumbered.has(group.primary.instanceRef?.id ?? ''))
		.map(function withRenumbering(group) {
			const lines = renumberings
				.filter(({ sourceId }) => group.primary.sourceRef?.id === sourceId)
				.map((renumbering) => renumberingLine({ renumbering, givesWayTo: group.primary }))
			return lines.length === 0 ? group : { ...group, companions: [...group.companions, ...lines] }
		})
	return { ...reportInstance, groups }
}

/** Write the renumberings whose source logical node's group is written (all of them without decisions). */
export async function writeSystemRenumbering(
	tx: Core.Transaction<Config>,
	params: WriteSystemRenumberingParams,
): Promise<void> {
	const { renumberings, acceptedSourceIds } = params
	for (const { instance, sourceId, to } of renumberings) {
		if (acceptedSourceIds && !acceptedSourceIds.has(sourceId)) continue
		await tx.update(instance, { attributes: { ['inst' satisfies Scl.AttributesOf<'LN'>]: to } })
	}
}

/** The report line of one renumbering. */
function renumberingLine(params: {
	renumbering: SystemRenumbering
	givesWayTo: DiffNode
}): DiffNode {
	const { renumbering, givesWayTo } = params
	return {
		change: 'modified',
		tagName: 'LN',
		instanceRef: renumbering.instance,
		attributeChanges: [{ name: 'inst', before: renumbering.from, after: renumbering.to }],
		...(givesWayTo.sourceRef ? { givesWayTo: givesWayTo.sourceRef } : {}),
		children: [],
	}
}

/** The `inst` numbers of a logical node's prefix and class in the given logical devices. */
function usedInsts(params: {
	node: AnyTreeRecord
	devices: readonly AnyTreeRecord[]
}): Set<number> {
	const slot = lnSlot(params.node)
	return new Set(
		params.devices.flatMap((device) =>
			device.tree
				.filter((child) => child.tagName === params.node.tagName && lnSlot(child) === slot)
				.map((child) =>
					Number(
						readAttribute({
							record: child,
							name: 'inst' satisfies Scl.AttributesOf<'LN'>,
							defaults: 'optional',
						}),
					),
				)
				.filter((inst) => Number.isInteger(inst)),
		),
	)
}

/** A logical node's prefix and class: the names its `inst` numbers within a logical device. */
function lnSlot(node: AnyTreeRecord): string {
	const prefix = readAttribute({
		record: node,
		name: 'prefix' satisfies Scl.AttributesOf<'LN'>,
		defaults: 'optional',
	})
	const lnClass = readAttribute({
		record: node,
		name: 'lnClass' satisfies Scl.AttributesOf<'LN'>,
		defaults: 'optional',
	})
	return `${prefix}|${lnClass}`
}

/** A tree's nodes by record id, each with its parent. */
function withParents(
	root: AnyTreeRecord,
): Map<string, { node: AnyTreeRecord; parent: AnyTreeRecord | undefined }> {
	const entries: [string, { node: AnyTreeRecord; parent: AnyTreeRecord | undefined }][] = []
	const pending: { node: AnyTreeRecord; parent: AnyTreeRecord | undefined }[] = [
		{ node: root, parent: undefined },
	]
	while (pending.length > 0) {
		const entry = pending.pop() as { node: AnyTreeRecord; parent: AnyTreeRecord | undefined }
		entries.push([entry.node.id, entry])
		pending.push(...entry.node.tree.map((child) => ({ node: child, parent: entry.node })))
	}
	return new Map(entries)
}
