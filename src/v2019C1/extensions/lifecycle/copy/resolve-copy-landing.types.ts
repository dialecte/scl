import type { Config, Scl } from '@/v2019C1/config'
import type { TopologyStructuralTag } from '@/v2019C1/constants'
import type { PlacementLevel } from '@/v2019C1/extensions/lifecycle/layers/topology'
import type { DecisionMappings } from '@/v2019C1/extensions/lifecycle/mapping/mapping.types'
import type * as Core from '@dialecte/core'

export type ResolveSourceLandingParams = {
	/** What the landing is read from: the document the copy is written in, or a query of it. */
	reader: Core.Query<Config>
	/** The document the copy reads. */
	sourceQuery: Core.Query<Config>
	/** The elements the copy places: the levels they sit on in the source are the rows. */
	primaryRefs: readonly Scl.Ref<Scl.ElementsOf>[]
	/**
	 * The primaries that only stand for a level (a Bay for the level of the Application it holds): they give the rows
	 * their levels, never their content, and land nowhere (the copy writes them under the anchor itself).
	 */
	standIns: readonly Scl.Ref<Scl.ElementsOf>[]
	/** The level the consumer pasted the copy under. */
	anchor: Scl.Ref<TopologyStructuralTag>
	/** The consumer's choices for the rows, by source level record id. */
	decisionMappings?: DecisionMappings
}

/** The rows of a landing by source levels, as the placement resolved them (decided or not). */
export type SourceLandingRows = {
	levels: PlacementLevel[]
}

export type LandOutsideFunctionsParams = {
	/** Where each function lands by its source level's row, by its record id. */
	functionLandings: ReadonlyMap<string, Scl.Ref<TopologyStructuralTag>>
	/** The functions the copied Bay composes from outside it. */
	outsideFunctionRefs: readonly Scl.Ref<Scl.ElementsOf>[]
	/** The level the Bay copy is pasted under: where a function of a level without a row lands. */
	anchor: Scl.Ref<TopologyStructuralTag>
}
