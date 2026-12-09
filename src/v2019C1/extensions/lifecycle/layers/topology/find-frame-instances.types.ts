import type { Config, Scl } from '@/v2019C1/config'
import type { ScopeCache, TemplateScope } from '@/v2019C1/extensions/lifecycle/instance'
import type { MatchKey } from '@/v2019C1/extensions/lifecycle/scenario-policy.types'
import type * as Core from '@dialecte/core'
import type { AnyTrackedRecord } from '@dialecte/core'

export type FindFrameInstancesParams = {
	sourceQuery: Core.Query<Config>
	/** The unit of the template: the first named level. */
	scopeRef: Scl.Ref<Scl.ElementsOf>
	matchKey?: MatchKey
	/** Only the levels below this element of the project. */
	within?: Scl.Ref<Scl.ElementsOf>
	/** The template's elements the scope leaves out (record ids): no evidence of an instance, no level of it. */
	leftOut?: ReadonlySet<string>
	/**
	 * The lineages of the unit's levels: a level of the project carrying the lineage of another of them is that level's
	 * instance, never one this level was mapped onto (a primary moving into a level the template gained still sits there).
	 */
	unitLineages?: ReadonlySet<string>
}

/** A level of the project an instance of a template's unit sits on. */
export type FrameInstance = {
	instance: AnyTrackedRecord
	/**
	 * The level is the project's own, the unit was mapped onto it: it does not carry the unit's
	 * lineage and only receives what the template contributes below it.
	 */
	projectOwned: boolean
}

/** What `keepFramesInScope` narrows: the frame instances found, to those the scope reaches. */
export type KeepFramesInScopeParams = {
	frames: readonly FrameInstance[]
	scope: TemplateScope
	scopeCache: ScopeCache
}
