import type { ScopeCache, ScopeMiss, TemplateScope } from './template-scope.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { MatchKey, ScenarioPolicy } from '@/v2019C1/extensions/lifecycle/scenario-policy.types'
import type * as Core from '@dialecte/core'
import type { AnyTrackedRecord } from '@dialecte/core'

export type ResolveAsdInstancesParams = {
	sourceQuery: Core.Query<Config>
	applicationRef: Scl.Ref<'Application'>
	/** What the update reaches, resolved once by the entry. */
	scope: TemplateScope
	/** The run's membership memo, shared with the entry. */
	scopeCache: ScopeCache
	sourceUuid: string | undefined
	policy: ScenarioPolicy
	matchKey: MatchKey
}

/**
 * The instances of an application an update or a report reaches:
 *  - `matched`: the `applications` in scope, written; the `readOnly` ones outside it, read for what they own and take but
 *    never written (an application above the target composing a function in scope). The functions they compose are
 *    reached by `scope` (see `findComposedFunctionsInScope`);
 *  - `kept`: none matched, yet the project holds elements carrying the application's own uuid (a fork), reconciled
 *    where each sits;
 *  - `first-placement`: no instance, nothing scoped: a new one is placed;
 *  - `miss`: a scoped target that holds no instance, and no composed function in scope; the entry refuses it when the
 *    scenario says so, inside, it reads as a first placement.
 */
export type AsdInstances =
	| { kind: 'matched'; applications: AnyTrackedRecord[]; readOnly: AnyTrackedRecord[] }
	| { kind: 'kept'; elements: AnyTrackedRecord[] }
	| { kind: 'first-placement' }
	| { kind: 'miss'; reason: ScopeMiss['reason'] }

export type FindComposedFunctionsInScopeParams = {
	scope: TemplateScope
	scopeCache: ScopeCache
	records: readonly AnyTrackedRecord[]
}

export type ReadsApplicationOutsideParams = Omit<
	ResolveAsdInstancesParams,
	'sourceUuid' | 'matchKey'
>
