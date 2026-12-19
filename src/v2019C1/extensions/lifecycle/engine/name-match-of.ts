import { readNameMatchTags } from './name-match-tags'

import type { NameMatching, NameMatchParams } from './pair-by-key.types'
import type { LifecycleScenario } from '@/v2019C1/extensions/lifecycle/contract.types'
import type { DecisionMappings } from '@/v2019C1/extensions/lifecycle/mapping/mapping.types'
import type { AnyRefOrRecord } from '@dialecte/core'

/**
 * The name matching of an update: only an update from a newer template (the `template` scenario, the default) of an
 * instance the project holds pairs what the template adds with what the project holds by name. Its choices are the
 * consumer's, none when it made none.
 */
export function nameMatchingOf(params: {
	scenario: LifecycleScenario | undefined
	instance: AnyRefOrRecord | undefined
	decisionMappings: DecisionMappings | undefined
	/** Default true; false turns the name mode off (the specification beside an IED, whose elements the IED walk pairs). */
	enabled?: boolean
}): NameMatching | undefined {
	const { scenario = 'template', instance, decisionMappings, enabled = true } = params
	if (!enabled || scenario !== 'template' || !instance?.id) return undefined
	return { decisions: decisionMappings ?? new Map(), placedForId: instance.id }
}

/** What the key pass reads of a caller's name matching: the tags it pairs, added to its choices. Absent: no name mode. */
export function nameMatchOf(nameMatching: NameMatching | undefined): NameMatchParams | undefined {
	return nameMatching && { ...nameMatching, tags: readNameMatchTags() }
}
