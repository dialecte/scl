import type { BayCopyScope } from './plan-bay-copy.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { DiffPolicy } from '@/v2019C1/extensions/lifecycle/engine/diff-policy.types'
import type { PlaceholderLineages } from '@/v2019C1/extensions/lifecycle/engine/placeholder-lineages.types'
import type { RemovalBase } from '@/v2019C1/extensions/lifecycle/engine/removal-base.types'
import type { DecisionMappings, ReportPass } from '@/v2019C1/extensions/lifecycle/mapping'
import type * as Core from '@dialecte/core'

export type ReportBayCopyParams = {
	/** The document the copy reads. */
	sourceQuery: Core.Query<Config>
	/** The Bay copied and what it is made of, read once. */
	scope: BayCopyScope
	/** The VoltageLevel the copy is pasted under. */
	anchor: Scl.Ref<Scl.ElementsOf>
	/** The consumer's choices for the rows of the report. */
	decisionMappings?: DecisionMappings
	/** What the whole report already listed and named. */
	pass?: ReportPass
	/** What tells an element the source dropped from one the project added: read once for the report. */
	removalBase: RemovalBase
	/** What the consumer's resolution tells the diff, read once. */
	diffPolicy: DiffPolicy
	/** The lineages a reference of the project may pair by name on. */
	placeholderLineages?: PlaceholderLineages
}
