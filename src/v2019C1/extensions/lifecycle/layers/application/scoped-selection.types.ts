import type { VariantSelection } from './variant-selection.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { ReferenceOutsideScope } from '@/v2019C1/extensions/lifecycle/engine/contribution-scope.types'
import type { ScopeCache, TemplateScope } from '@/v2019C1/extensions/lifecycle/instance'
import type { DecisionMappings } from '@/v2019C1/extensions/lifecycle/mapping'
import type { MatchKey } from '@/v2019C1/extensions/lifecycle/scenario-policy.types'
import type * as Core from '@dialecte/core'
import type { AnyTrackedRecord } from '@dialecte/core'

export type ResolveScopedSelectionsParams = {
	sourceQuery: Core.Query<Config>
	applicationRef: Scl.Ref<'Application'>
	/** The instances of the application the update writes. */
	applicationInstances: readonly AnyTrackedRecord[]
	/** The instances of the application outside the scope: claimers of the functions they own and take, never written. */
	readOnlyInstances?: readonly AnyTrackedRecord[]
	/** What each instance's selection of functional variants leaves out, by instance record id. */
	selections: ReadonlyMap<string, VariantSelection>
	/** Where a first placement lands, for the standings. */
	anchor?: Scl.Ref<Scl.ElementsOf>
	matchKey: MatchKey
	decisionMappings?: DecisionMappings
	scope: TemplateScope
	scopeCache: ScopeCache
}

/**
 * What an instance leaves out of its template once the scope is told: the selection of its variants, with the functions
 * its template gained whose level lies outside the scope and the references composing them left out too, and those
 * references, told of.
 */
export type ScopedSelection = {
	selection: VariantSelection
	referencesNotPlaced: ReferenceOutsideScope[]
}
