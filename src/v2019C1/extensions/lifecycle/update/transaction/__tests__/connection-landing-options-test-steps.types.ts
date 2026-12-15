import type { LandingChoices } from '../connection-landings-test-steps.types'
import type { Config } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'

export type LandingOptionsOfParams = {
	sourceQuery: Core.Query<Config>
	targetQuery: Core.Query<Config>
	choices: LandingChoices
}
