import type { ScopeCache, ScopeMiss, TemplateScope } from './template-scope.types'
import type { Scl } from '@/v2019C1/config'
import type { MatchKey, ScenarioPolicy } from '@/v2019C1/extensions/lifecycle/scenario-policy.types'
import type { AnyRefOrRecord, AnyTrackedRecord, AnyTreeRecord } from '@dialecte/core'

export type ResolveFsdInstancesParams = {
	/** What the update reaches, resolved once by the entry. */
	scope: TemplateScope
	/** The run's membership memo, shared with the entry. */
	scopeCache: ScopeCache
	/** Where a first placement lands: it also gives the tag an instance of the function has. */
	anchor: Scl.Ref<Scl.ElementsOf>
	sourceUuid: string | undefined
	policy: ScenarioPolicy
	matchKey: MatchKey
}

/**
 * The instances of a function an update or a report reaches:
 *  - `matched`: the instances of the template;
 *  - `kept`: none matched, yet the project holds elements carrying the function's own uuid (a fork), reconciled where
 *    each sits;
 *  - `first-placement`: no instance, nothing scoped: a new one is placed;
 *  - `miss`: a scoped target that holds no instance; the entry refuses it when the scenario says so, inside, it
 *    reads as a first placement.
 */
export type FsdInstances =
	| { kind: 'matched'; instances: AnyTreeRecord[] }
	| { kind: 'kept'; elements: AnyTrackedRecord[] }
	| { kind: 'first-placement' }
	| { kind: 'miss'; reason: ScopeMiss['reason'] }

/** What `readTrees` reads: the trees of some records or refs, in their order. */
export type ReadTreesParams = { refs: readonly AnyRefOrRecord[] }
