import type { Config } from '@/v2019C1/config'
import type { SourceFunctionRef } from '@/v2019C1/extensions/lifecycle/contract.types'
import type { ContributionScope } from '@/v2019C1/extensions/lifecycle/engine/contribution-scope.types'
import type { CopyMappingScope, DecisionMappings } from '@/v2019C1/extensions/lifecycle/mapping'
import type { MatchKey } from '@/v2019C1/extensions/lifecycle/scenario-policy.types'
import type * as Core from '@dialecte/core'

export type JoinFunctionRolesParams = {
	/** The document the function is copied in: the source and the target of the copy. */
	sourceQuery: Core.Query<Config>
	/** The function copied. */
	functionRef: SourceFunctionRef
	/** What the roles' references may name: the function copied and what it holds. */
	scope: ContributionScope
	matchKey: MatchKey
	/** The consumer's choices for the roles, by source record id. */
	decisionMappings?: DecisionMappings
	/** Where the copy lands: a role held by a level it lands inside is its own. */
	copy: CopyMappingScope
}
