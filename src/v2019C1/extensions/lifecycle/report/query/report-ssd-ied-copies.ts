import { reportIedInstance } from './report-ied-instance'

import { toRef } from '@dialecte/core/helpers'

import { withUpdateHolds } from '@/v2019C1/extensions/lifecycle/engine/reference-retargets'
import { linkSpecificationBindings } from '@/v2019C1/extensions/lifecycle/layers/ied/link-specification-bindings'
import {
	readCommunicationOf,
	readSourceSubNetworks,
} from '@/v2019C1/extensions/lifecycle/layers/ied/place-ied-communication'
import { readSsdIedInstances } from '@/v2019C1/extensions/lifecycle/layers/ied/ssd-ied-instances'

import type {
	BelongsToFrameParams,
	ChangesNotAppliedParams,
	IedCopiesReport,
	LinkIedCopiesParams,
	ReportIedCopiesParams,
} from './report-ssd-ied-copies.types'
import type { Config, Scl } from '@/v2019C1/config'
import type {
	ReportedElement,
	ReportInstance,
	ReportWarning,
} from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SsdIedCopy } from '@/v2019C1/extensions/lifecycle/layers/ied/ssd-ied-instances.types'
import type * as Core from '@dialecte/core'

/**
 * What an update of a substation template changes in the IED copies of the instances it covers: one instance per S-IED
 * copy, read as `report.ied` reads an update of an IED found by lineage (its tree diffed with the template IED's, what the
 * template's Communication adds for it as companions), the specification beside it left to the topology's own report.
 * A copy a real IED replaced, a copy of a real IED the template carries and a copy frozen by its engineering right are no
 * instance: the changes the update would have made in each are told of (`ied-changes-not-applied`), as an IED the
 * template carries that an instance holds no copy of (`ied-not-in-instance`): it is never added again.
 *
 * Why not `reportIed` / `reportIedUpdate`: they resolve the scenario and the placement offered for one IED (refusals R1 and
 * R2) and read the specification of an ISD (R3); a copy is found by lineage from the frames, the cascade places no IED and
 * reads no ISD, so only the per-copy instance read (`reportIedInstance`) is shared.
 */
export async function reportIedCopies(
	query: Core.Query<Config>,
	params: ReportIedCopiesParams,
): Promise<IedCopiesReport> {
	const { sourceQuery, policy } = params
	const copies = await readSsdIedInstances(query, {
		sourceQuery,
		scopeRef: params.scopeRef,
		leftOut: params.leftOut,
		frames: params.frames,
		matchKey: policy.matchKey,
	})
	const root = await query.getRoot()
	const projectRoot = toRef(root) as Scl.Ref<'SCL'>
	// what the update holds, read once: no specification is read here, the topology's report holds it
	const removalBase = await withUpdateHolds({
		removalBase: params.removalBase,
		sourceQuery,
		target: query,
	})
	async function readCopy(copy: SsdIedCopy): Promise<ReportInstance> {
		// the copy's slice of the source Communication, read once for its connections' report
		const description = await readCommunicationOf(sourceQuery, { iedRef: copy.source })
		const sourceSubNetworks = await readSourceSubNetworks(sourceQuery, {
			descriptions: [description],
		})
		const { reportInstance } = await reportIedInstance(query, {
			sourceQuery,
			iedRef: copy.source,
			description,
			sourceSubNetworks,
			anchor: projectRoot,
			fileType: undefined,
			diffPolicy: params.diffPolicy,
			placeholderLineages: params.placeholderLineages,
			instance: copy.instance,
			correlation: 'lineage',
			policy,
			removalBase,
			fileCommunications: undefined,
		})
		return reportInstance
	}

	const instances: ReportInstance[] = []
	const byFrame = new Map<string, ReportInstance[]>()
	for (const copy of copies.updated) {
		const reportInstance = await readCopy(copy)
		instances.push(reportInstance)
		for (const frame of copy.frames) {
			const frameId = frame.id ?? ''
			byFrame.set(frameId, [...(byFrame.get(frameId) ?? []), reportInstance])
		}
	}
	const warnings: ReportWarning[] = [...copies.notInInstance]
	const notApplied = [
		...copies.left.map((copy) => ({ copy, reason: copy.reason })),
		...copies.frozen.map((copy) => ({ copy, reason: 'ied-frozen' as const })),
	]
	for (const { copy, reason } of notApplied) {
		const copyInstance = await readCopy(copy)
		const changes = changesOf(copyInstance)
		if (changes.length === 0) continue
		warnings.push(changesNotApplied({ copy, reason, changes }))
	}
	return { instances, byFrame, warnings }
}

/** The warning of a copy the update leaves as it is, with what it would have changed in it. */
function changesNotApplied(params: ChangesNotAppliedParams): ReportWarning {
	const { copy, reason, changes } = params
	return {
		code: 'ied-changes-not-applied',
		reason,
		ied: toRef(copy.instance),
		source: copy.source,
		instance: copy.frame,
		implementedBy: copy.implementedBy,
		changes,
	}
}

/**
 * What the template changes in a copy: the primary of each group, the template's element when it adds it, the
 * project's otherwise. An element the project added (`target-only`) is its own, never a change of the template.
 */
function changesOf(reportInstance: ReportInstance): ReportedElement[] {
	return reportInstance.groups.flatMap(function templateChangeOf(group): ReportedElement[] {
		if (group.change === 'target-only') return []
		const { primary } = group
		const ref = primary.change === 'added' ? primary.sourceRef : primary.instanceRef
		return ref ? [{ tagName: primary.tagName, id: ref.id }] : []
	})
}

/**
 * Make what the topology's groups of each frame instance gain depend on the IED copy of that instance: an LNode bound to a
 * logical node the copy gains goes with the group adding it, never with another instance's copy (the template's uuids
 * are the same in every instance). The groups of a frame instance are its own, those of the primaries placed for it and
 * those of the primaries it holds.
 *
 * Why not `linkCarriedIedBindings`: that one links a first placement's carried IEDs to every placement group of the unit;
 * here each frame instance links to its own copies only, so another instance's copy never carries its LNode.
 */
export async function linkIedCopies(
	query: Core.Query<Config>,
	params: LinkIedCopiesParams,
): Promise<void> {
	const { sourceQuery, copies, frameInstances, primaryInstances } = params
	// what every frame instance holds, read once for all of them
	const held = await idsHeldByEach(query, frameInstances)
	for (const [frameId, iedInstances] of copies.byFrame) {
		const frameInstance = frameInstances.find((instance) => instance.rootRef?.id === frameId)
		const heldByFrame = held.get(frameId) ?? new Set<string>()
		const belonging = [frameInstance, ...primaryInstances].filter(
			(instance): instance is ReportInstance =>
				instance !== undefined &&
				(instance === frameInstance || belongsToFrame({ instance, frameId, held: heldByFrame })),
		)
		await linkSpecificationBindings(sourceQuery, {
			iedGroups: iedInstances.flatMap((instance) => instance.groups),
			specificationGroups: belonging.flatMap((instance) => instance.groups),
		})
	}
}

/** The record ids each frame instance holds (by its id): one batched read of what they hold. */
async function idsHeldByEach(
	query: Core.Query<Config>,
	frameInstances: readonly ReportInstance[],
): Promise<ReadonlyMap<string, ReadonlySet<string>>> {
	const roots = frameInstances.flatMap((instance) =>
		instance.rootRef ? [instance.rootRef as Scl.Ref<Scl.ElementsOf>] : [],
	)
	const below = await query.any.findDescendantsOfEach(roots)
	return new Map(
		roots.map((root, position) => [
			root.id ?? '',
			new Set(
				Object.values(below[position] ?? {}).flatMap((records) =>
					records.map((record) => record.id),
				),
			),
		]),
	)
}

/** Whether a primary's instance is placed for the frame instance, or held under it. */
function belongsToFrame(params: BelongsToFrameParams): boolean {
	const { instance, frameId, held } = params
	if (instance.placedFor) return instance.placedFor.id === frameId
	return instance.rootRef?.id !== undefined && held.has(instance.rootRef.id)
}
