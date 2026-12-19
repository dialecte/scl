import type { Config, Scl } from '@/v2019C1/config'
import type { KeepNameTypesFrom } from '@/v2019C1/extensions/data-model/transaction'
import type {
	SourceFunctionRef,
	LifecycleScenario,
} from '@/v2019C1/extensions/lifecycle/contract.types'
import type { DecisionMap, DiffReport } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { PlaceholderLineages } from '@/v2019C1/extensions/lifecycle/engine/placeholder-lineages.types'
import type { RemovalBase } from '@/v2019C1/extensions/lifecycle/engine/removal-base.types'
import type { ScopeCache, TemplateScope } from '@/v2019C1/extensions/lifecycle/instance'
import type { ScopeContainerTag } from '@/v2019C1/extensions/lifecycle/instance/template-scope.types'
import type { VariantSelection } from '@/v2019C1/extensions/lifecycle/layers/application'
import type { DecisionMappings } from '@/v2019C1/extensions/lifecycle/mapping'
import type { RedirectMapping } from '@/v2019C1/extensions/reference/transaction/apply-uuid-remap.types'
import type * as Core from '@dialecte/core'

/** What the fsd update reconciles from, once its entry resolved the scope. */
export type ReconcileFsdParams = {
	sourceQuery: Core.Query<Config>
	functionRef: SourceFunctionRef
	targetParent: Scl.Ref<Scl.ElementsOf>
	/** `instantiate` forces a fresh instance; `template` (default) reconciles. */
	scenario?: LifecycleScenario
	/** Default true; false for the specification beside an IED, whose elements the IED walk pairs: no name matching. */
	matchesByName?: boolean
	/** Placed afresh by a larger operation: a new instance whatever the project holds. */
	placesFresh?: boolean
	/** A function the template gained is matched with the project's own of its name under `targetParent`, as the report offered. */
	matchesGainedByName?: boolean
	/** The previous revision of the file, for a fork: see {@link LifecycleRevisionBase}. Refused by another scenario. */
	baseQuery?: Core.Query<Config>
	/** What tells a dropped element from the project's own, when the caller read it already (once per apply). */
	removalBase?: RemovalBase
	/** The lineages a reference of the project may pair by name on: see `PlaceholderLineages`. */
	placeholderLineages?: PlaceholderLineages
	/** Multi-instance gate: partitioned per instance by `instanceScopeId`. */
	report?: DiffReport
	decisions?: DecisionMap
	/** Type-dedup name authority, forwarded to `importTypes`. Default `'target'`. */
	keepNameTypesFrom?: KeepNameTypesFrom
	/** The instances the update reaches, resolved once by its entry. Absent = every instance. */
	scope?: TemplateScope
	/** The run's membership memo, made with the scope. */
	scopeCache?: ScopeCache
	/**
	 * What the template's elements outside the primary stand for in the project, beyond what the update matches by
	 * lineage: for the specification of an IED, the IED's logical nodes, so an LNode the update adds is bound to the
	 * IED updated, not to another placed from the same template.
	 */
	redirectMappings?: readonly RedirectMapping[]
	/** The consumer's choices for the shared elements the function is classified by. */
	decisionMappings?: DecisionMappings
	/** The function is placed by this operation alone (an FSD): see `instantiate.fsd`. */
	resolvePlacement?: boolean
	/** Placed as part of a larger template: see `instantiate.fsd`. */
	partOfTemplate?: boolean
	/**
	 * What a first placement is made for, when the report lists it once per instance: the instance
	 * of the application that gained it, or the instance of the unit of a larger template (the
	 * level it sits on) — the same before and after the write. Default: `targetParent`.
	 */
	placedFor?: Scl.Ref<Scl.ElementsOf>
	/**
	 * What the selection of functional variants of the application instances composing the function leaves out of
	 * its template: neither added nor written, at any depth.
	 */
	selection?: VariantSelection
}

/** What `tx.lifecycle.update.fsd` takes: the reconcile's own, with the one element the consumer started from. */
export type UpdateFsdParams = Omit<ReconcileFsdParams, 'scope' | 'scopeCache'> & {
	/** Scope to the instances under (a level) or around (a function, a subfunction) this element. Absent = all. */
	targetInstance?: Scl.Ref<ScopeContainerTag | 'Function' | 'SubFunction'>
}
