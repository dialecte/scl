import type { Config } from '@/v2019C1/config'
import type { SourceFunctionRef } from '@/v2019C1/extensions/lifecycle/contract.types'
import type { ContributionScope } from '@/v2019C1/extensions/lifecycle/engine/contribution-scope.types'
import type { CopyMappingScope, DecisionMappings } from '@/v2019C1/extensions/lifecycle/mapping'
import type { MatchKey } from '@/v2019C1/extensions/lifecycle/scenario-policy.types'
import type { RedirectMapping } from '@/v2019C1/extensions/reference/transaction/apply-uuid-remap.types'
import type * as Core from '@dialecte/core'

export type JoinFunctionRolesParams = {
	/** The document the function is copied from: the one it is pasted into, or another of the project. */
	sourceQuery: Core.Query<Config>
	/** The function copied. */
	functionRef: SourceFunctionRef
	/** What the roles' references may name: the function copied and what it holds. */
	scope: ContributionScope
	matchKey: MatchKey
	/** The consumer's choices for the roles, by source record id. */
	decisionMappings?: DecisionMappings
	/** Where the source levels land, as the report reads them: a role of the same name is looked for there. */
	landings: readonly RedirectMapping[]
	/** A copy inside one document: where it lands, a role held by a level it lands inside its own. None across documents. */
	copy?: CopyMappingScope
	/** The copy reads the document it writes: a role it contributes into may be the very element it reads. */
	sameDocument: boolean
}
