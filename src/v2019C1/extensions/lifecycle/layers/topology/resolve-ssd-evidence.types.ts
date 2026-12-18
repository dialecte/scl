import type { FrameInstance } from './find-frame-instances.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { TopologyStructuralTag } from '@/v2019C1/constants'
import type {
	ScopeCache,
	SsdTemplateScope,
	TemplateScope,
} from '@/v2019C1/extensions/lifecycle/instance'
import type { MatchKey, ScenarioPolicy } from '@/v2019C1/extensions/lifecycle/scenario-policy.types'
import type * as Core from '@dialecte/core'

export type ResolveSsdEvidenceParams = {
	sourceQuery: Core.Query<Config>
	/** The unit of the template: the first named level. */
	scopeRef: Scl.Ref<TopologyStructuralTag>
	applicationRefs: readonly Scl.Ref<'Application'>[]
	standaloneFunctions: readonly Scl.Ref<'Function'>[]
	matchKey: MatchKey
	/** What the scope leaves out (record ids): no evidence of an instance. */
	leftOut?: ReadonlySet<string>
	/** The frames and the primaries the update or the report reaches. */
	scope: SsdTemplateScope
	scopeCache: ScopeCache
	/** What the scenario does with a scoped target holding no instance: only a scenario that places counts a frame as evidence. */
	scopedMiss: ScenarioPolicy['scopedMiss']
}

/** What the project holds of an ssd scope, inside the scope the operation reaches. */
export type SsdEvidence = {
	/** The levels an earlier placement put the unit on, lineage-carrying and mapped alike, in the scope. */
	frames: FrameInstance[]
	/** The scope holds no instance: reconciling it is a first placement, whatever operation was asked for. */
	firstPlacement: boolean
	/**
	 * The levels an earlier placement put the unit on that hold the start but lie above the scope: never reconciled
	 * (C1), told of (`template-part-not-updated`) or named by the refusal (`meta.instanceAbove`). Empty when none.
	 */
	above?: FrameInstance[]
}

/** What the frames above a scope are read from: the frames found, and the ones the scope keeps. */
export type FramesAboveParams = HoldsScopeRootParams & { kept: readonly FrameInstance[] }

export type HoldsScopeRootParams = {
	/** The frame instances found, in the scope or not. */
	frames: readonly FrameInstance[]
	scope: TemplateScope
	scopeCache: ScopeCache
}
