import { buildReportInstance } from './report-instance'

import { toRef } from '@dialecte/core/helpers'

import { diff } from '@/v2019C1/extensions/lifecycle/engine/diff'
import { withCompanion } from '@/v2019C1/extensions/lifecycle/layers/ied/carried-ied-placement'
import { readInstanceRedirects } from '@/v2019C1/extensions/lifecycle/layers/ied/instance-redirects'
import { describeIedCommunication } from '@/v2019C1/extensions/lifecycle/layers/ied/place-ied-communication'
import {
	readSystemRenumbering,
	withSystemRenumbering,
} from '@/v2019C1/extensions/lifecycle/layers/ied/renumber-system-elements'
import { startsFromNamedIed } from '@/v2019C1/extensions/lifecycle/layers/ied/resolve-ied-instance'

import type { ReportedIedInstance, ReportIedInstanceParams } from './report-ied.types'
import type { Config, Scl } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'

/**
 * The report instance of the IED an update changes: its tree diffed with the source's (the root held when the update
 * starts from it), with what the source's Communication part adds for it as companions of the IED's group (not for a
 * fork's own Communication), and how the IED was found; with what the walk's key pass paired, which a fork's
 * Communication follows.
 */
export async function reportIedInstance(
	query: Core.Query<Config>,
	params: ReportIedInstanceParams,
): Promise<ReportedIedInstance> {
	const { sourceQuery, iedRef, instance, policy, correlation, removalBase, fileCommunications } =
		params
	const { matchKey, namesFollow } = policy
	const iedDiff = await diff({
		sourceQuery,
		targetQuery: query,
		sourceRootRef: iedRef,
		instanceRootRef: instance,
		matchKey,
		namesFollow,
		removalBase,
		diffPolicy: params.diffPolicy,
		placeholderLineages: params.placeholderLineages,
		// an IED the update starts from is the source IED's counterpart by decision
		pinnedRoot: startsFromNamedIed({ correlation }),
		guard: params.guard,
	})
	// a connection of an access point the IED holds is the project's, as its lineage or the walk's key pass pairs it: the
	// template's lands on it (read only when the IED's connections are described, not for a fork's own Communication)
	const redirectMappings = fileCommunications
		? []
		: await readInstanceRedirects(query, { instance, matchKey, keyPairings: iedDiff.keyPairings })
	const communication = fileCommunications
		? undefined
		: await describeIedCommunication(query, {
				sourceQuery,
				iedRef,
				anchor: params.anchor,
				matchKey,
				diffPolicy: params.diffPolicy,
				placeholderLineages: params.placeholderLineages,
				redirectMappings,
			})
	const instanceDiff = withCompanion({ instanceDiff: iedDiff, iedRef, companion: communication })
	const built = await buildReportInstance(query, {
		instanceDiff,
		instance,
		sourceQuery,
		sourceRef: iedRef,
	})
	// how the IED was found: a started-from IED's key pairings are told once, as one warning; a logical node the system
	// tool made gives way to the device file's of its key, renumbered in that node's group
	const found = correlation ? { ...built, correlation } : built
	// given a base the walk adds what the base does not pair, so a logical node the project made gives way in either case
	const { keyPairings } = iedDiff
	if (!startsFromNamedIed({ correlation }) && removalBase.kind !== 'template-base')
		return { reportInstance: found, keyPairings }
	const renumberings = await readSystemRenumbering(query, {
		sourceQuery,
		iedRef,
		instanceRef: toRef(instance) as Scl.Ref<'IED'>,
		matchKey,
	})
	return {
		reportInstance: withSystemRenumbering({ reportInstance: found, renumberings }),
		keyPairings,
	}
}
