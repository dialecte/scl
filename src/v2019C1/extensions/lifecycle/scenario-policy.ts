import { SCENARIO_POLICIES, TEMPLATE_BASE_VERBS } from './scenario-policy.constants'

import { throwDialecteError } from '@dialecte/core'

import { SCL_ERRORS } from '@/v2019C1/errors'

import type { LifecycleScenario, LifecycleVerb } from './contract.types'
import type { ScenarioPolicy, ScenarioPolicyParams } from './scenario-policy.types'
import type { Config } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'

/**
 * The policy a verb follows: the scenario's row (`template` when none is asked for). An element placed afresh by a
 * larger operation keeps the scenario's identity and naming, but is matched to no instance and brings references of
 * its own.
 */
export function scenarioPolicy(params: ScenarioPolicyParams = {}): ScenarioPolicy {
	const { scenario = 'template', placesFresh = false } = params
	const policy = SCENARIO_POLICIES[scenario]
	return placesFresh ? placedFresh(policy) : policy
}

/** The policy of an element a larger operation places afresh: matched to no instance, its references its own. */
export function placedFresh(policy: ScenarioPolicy): ScenarioPolicy {
	return { ...policy, matchesInstances: false, refsAlwaysAdded: true }
}

/**
 * Refuse a base given to an operation that does not read one: a fork reads the previous revision of its file, and an
 * IED template update reads the version of the device file the IED was placed from (`TEMPLATE_BASE_VERBS`).
 */
export function assertRevisionBaseFits(params: {
	verb: LifecycleVerb
	scenario: LifecycleScenario | undefined
	baseQuery: Core.Query<Config> | undefined
}): void {
	const { verb, scenario = 'template', baseQuery } = params
	if (!baseQuery || SCENARIO_POLICIES[scenario].removalBase === 'revision') return
	if (scenario === 'template' && TEMPLATE_BASE_VERBS.has(verb)) return
	throwDialecteError(SCL_ERRORS.REVISION_BASE_WITHOUT_FORK, {
		meta: { scenario, verb },
		detail: `a base is given to "${scenario}" of "${verb}": only a fork, or an IED template update, reads one`,
	})
}
