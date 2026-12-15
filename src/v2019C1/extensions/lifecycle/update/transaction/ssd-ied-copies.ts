import { reconcileIed } from './ied'
import { updateProcessSection } from './process-section'

import { toRef } from '@dialecte/core/helpers'

import { scopeWithin } from '@/v2019C1/extensions/lifecycle/instance'
import { DEFAULT_SSD_FILE_TYPE } from '@/v2019C1/extensions/lifecycle/instantiate/transaction/ssd.constants'
import { readInstanceRedirectsOfEach } from '@/v2019C1/extensions/lifecycle/layers/ied/instance-redirects'
import { readSsdIedInstances } from '@/v2019C1/extensions/lifecycle/layers/ied/ssd-ied-instances'
import {
	findFrameInstances,
	keepFramesInScope,
} from '@/v2019C1/extensions/lifecycle/layers/topology'

import type {
	ReconcileIedCopiesParams,
	ReconciledIedCopies,
	UpdateEachInstanceParams,
	WrittenInstances,
} from './ssd-ied-copies.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { SsdIedCopy } from '@/v2019C1/extensions/lifecycle/layers/ied/ssd-ied-instances.types'
import type { RedirectMapping } from '@/v2019C1/extensions/reference/transaction/apply-uuid-remap.types'
import type * as Core from '@dialecte/core'

/**
 * Reconcile the IED copy of each instance of the template the update covers with the template's IED, as `update.ied`
 * reconciles an IED found by lineage (`reconcileIed`, called as it is): the copies `readSsdIedInstances` says to update,
 * as the report listed them, their groups deciding what is written. A copy a real IED replaced, a real IED, a copy frozen
 * by its engineering right and an IED an instance lacks are never written. Returns what the logical nodes of each
 * instance's copies stand for, so what an instance gains binds to its own copy.
 */
export async function reconcileIedCopies(
	tx: Core.Transaction<Config>,
	params: ReconcileIedCopiesParams,
): Promise<ReconciledIedCopies> {
	const { sourceQuery, scope, policy, removalBase } = params
	const { matchKey } = policy
	const frameInstances = await findFrameInstances(tx, {
		sourceQuery,
		scopeRef: scope.root,
		matchKey,
		leftOut: scope.leftOut,
	})
	const inScope = await keepFramesInScope(tx, {
		frames: frameInstances,
		scope: params.templateScope?.frames ?? { kind: 'whole' },
		scopeCache: params.scopeCache ?? new Map(),
	})
	const frames = inScope.map(
		(frameInstance) => toRef(frameInstance.instance) as Scl.Ref<Scl.ElementsOf>,
	)
	const copies = await readSsdIedInstances(tx, {
		sourceQuery,
		scopeRef: scope.root,
		leftOut: scope.leftOut,
		frames,
		matchKey,
	})
	const root = await tx.getRoot()
	const anchor = toRef(root) as Scl.Ref<'SCL'>
	const ieds: ReconciledIedCopies['ieds'] = []
	const redirectsByFrame = new Map<string, RedirectMapping[]>()
	const reconciledCopies: SsdIedCopy[] = []
	for (const copy of copies.updated) {
		// the copy's own instance of the report: its groups alone decide whether it follows the new revision
		const own = params.report?.instances.find(
			(instance) => instance.rootRef?.id === copy.instance.id,
		)
		// a copy the report did not list is not written: what is applied is what was shown
		if (params.report && !own) continue
		const copyReport = params.report && own ? { ...params.report, instances: [own] } : params.report
		// a copy the report lists with nothing to change is read for its redirects only: nothing is written to it, nothing recorded
		const unchanged = own !== undefined && own.groups.length === 0
		const reconciled = unchanged
			? []
			: await reconcileIed(tx, {
					sourceQuery,
					iedRef: copy.source,
					anchor,
					fileType: params.fileType ?? DEFAULT_SSD_FILE_TYPE,
					scenario: 'template',
					report: copyReport,
					decisions: params.decisions,
					keepNameTypesFrom: params.keepNameTypesFrom,
					takeOver: params.takeOver,
					decisionMappings: params.decisionMappings,
					instance: copy.instance,
					correlation: 'lineage',
					updatesProjectIed: false,
					policy,
					removalBase,
					placeholderLineages: params.placeholderLineages ?? new Set(),
				})
		ieds.push(...reconciled)
		reconciledCopies.push(copy)
	}
	// what the copies hold now, the logical nodes they just gained included: every copy's tree read in one batch
	const redirects = await readInstanceRedirectsOfEach(tx, {
		instances: reconciledCopies.map((copy) => copy.instance),
		matchKey,
	})
	for (const [position, copy] of reconciledCopies.entries()) {
		// every instance the copy is tied to binds what it gains to it
		for (const frame of copy.frames) {
			const frameId = frame.id ?? ''
			redirectsByFrame.set(frameId, [
				...(redirectsByFrame.get(frameId) ?? []),
				...redirects[position],
			])
		}
	}
	return { ieds, frames, redirectsByFrame }
}

/**
 * Update the instances of the template one after the other, each finding the logical nodes of its own IED copy: the
 * template's uuids are the same in every instance, so the copies' cannot be handed to one pass over all of them.
 */
export async function updateEachInstance(
	tx: Core.Transaction<Config>,
	params: UpdateEachInstanceParams,
): Promise<WrittenInstances> {
	const { process, copies } = params
	const written: WrittenInstances = { applications: [], functions: [] }
	for (const frame of copies.frames) {
		const updated = await updateProcessSection(tx, {
			...process,
			// the instance and what lies under it, no level above it (R7)
			templateScope: {
				frames: scopeWithin({ roots: [frame] }),
				primaries: scopeWithin({ roots: [frame] }),
			},
			redirectMappings: copies.redirectsByFrame.get(frame.id ?? '') ?? [],
		})
		written.applications.push(...updated.applications)
		written.functions.push(...updated.functions)
	}
	return written
}
