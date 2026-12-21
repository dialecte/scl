import type { BayCopyScope } from './plan-bay-copy.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { Resolution } from '@/v2019C1/extensions/lifecycle/contract.types'
import type { DecisionMap, DiffReport } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { PlaceholderLineages } from '@/v2019C1/extensions/lifecycle/engine/placeholder-lineages.types'
import type { DecisionMappings } from '@/v2019C1/extensions/lifecycle/mapping'
import type * as Core from '@dialecte/core'

export type ApplyBayCopyParams = {
	/** The document the copy reads. */
	sourceQuery: Core.Query<Config>
	/** The Bay copied and what it is made of, read once. */
	scope: BayCopyScope
	/** The VoltageLevel the copy is pasted under. */
	anchor: Scl.Ref<Scl.ElementsOf>
	/** The report the consumer decided on: the groups the decisions answer, annotated with what the copy wrote. */
	report: DiffReport
	/** What the consumer decided for the groups of the report. */
	decisions: DecisionMap | undefined
	/** The consumer's choices for the rows of the report. */
	decisionMappings: DecisionMappings | undefined
	/** What the consumer resolved: the side keeping the name of a data type both documents hold, the name an IED takes. */
	resolution?: Resolution
	/** The lineages a reference of the project may pair by name on. */
	placeholderLineages?: PlaceholderLineages
}
