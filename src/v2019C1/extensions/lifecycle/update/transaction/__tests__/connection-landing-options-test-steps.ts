import { sourceChoices } from '../connection-landings-test-steps'

import type { LandingOptionsOfParams } from './connection-landing-options-test-steps.types'

/** The landing options a verb is given for a case's choices: none at all when the case makes none. */
export async function landingOptionsOf(params: LandingOptionsOfParams) {
	const { sourceQuery, targetQuery, choices } = params
	if (Object.keys(choices).length === 0) return {}
	return sourceChoices({ sourceQuery, targetQuery, choices })
}
