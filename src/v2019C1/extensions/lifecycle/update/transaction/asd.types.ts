import type { Config, Scl } from '@/v2019C1/config'
import type { KeepNameTypesFrom } from '@/v2019C1/extensions/data-model/transaction'
import type {
	AppliedFunction,
	AppliedInstance,
} from '@/v2019C1/extensions/lifecycle/apply/apply.types'
import type {
	LifecycleScenario,
	SharedFunctions,
} from '@/v2019C1/extensions/lifecycle/contract.types'
import type { DecisionMap, DiffReport } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { PlaceholderLineages } from '@/v2019C1/extensions/lifecycle/engine/placeholder-lineages.types'
import type { RemovalBase } from '@/v2019C1/extensions/lifecycle/engine/removal-base.types'
import type { ScopeCache, TemplateScope } from '@/v2019C1/extensions/lifecycle/instance'
import type { ScopeContainerTag } from '@/v2019C1/extensions/lifecycle/instance/template-scope.types'
import type { DecisionMappings } from '@/v2019C1/extensions/lifecycle/mapping'
import type { RedirectMapping } from '@/v2019C1/extensions/reference/transaction/apply-uuid-remap.types'
import type * as Core from '@dialecte/core'

/** What the asd update reconciles from, once its entry resolved the scope. */
export type ReconcileAsdParams = {
	sourceQuery: Core.Query<Config>
	applicationRef: Scl.Ref<'Application'>
	targetParent: Scl.Ref<Scl.ElementsOf>
	/** `instantiate` forces a fresh instance; `template` (default) reconciles. */
	scenario?: LifecycleScenario
	/** Default true; false for the specification beside an IED, whose elements the IED walk pairs: no name matching. */
	matchesByName?: boolean
	/** Placed afresh by a larger operation: a new instance whatever the project holds. */
	placesFresh?: boolean
	/** The previous revision of the file, for a fork: see {@link LifecycleRevisionBase}. Refused by another scenario. */
	baseQuery?: Core.Query<Config>
	/** Whether a first placement stands on a function another application placed there: see `Resolution.sharedFunctions`. */
	sharedFunctions?: SharedFunctions
	/** What tells a dropped element from the project's own, when the caller read it already (once per apply). */
	removalBase?: RemovalBase
	/**
	 * The functions the larger update reconciles as standalone ones beside the application (a substation scope's): one
	 * the application no longer composes is updated as such, never dropped (see `findDroppedComposedFunctions`).
	 */
	standaloneFunctions?: readonly Scl.Ref<'Function'>[]
	/** The lineages a reference of the project may pair by name on: see `PlaceholderLineages`. */
	placeholderLineages?: PlaceholderLineages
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
	/** The consumer's choices for the shared elements the application refers to. */
	decisionMappings?: DecisionMappings
	/** The application is placed by this operation alone (an ASD): see `instantiate.asd`. */
	resolvePlacement?: boolean
	/** Placed as part of a larger template: see `instantiate.asd`. */
	partOfTemplate?: boolean
	/**
	 * What a first placement is made for, when the report lists it once per instance of the unit
	 * of a larger template: that instance (the level it sits on) — the same before and after the
	 * write. Default: `targetParent`.
	 */
	placedFor?: Scl.Ref<Scl.ElementsOf>
}

/** What `tx.lifecycle.update.asd` takes: the reconcile's own, with the one element the consumer started from. */
export type UpdateAsdParams = Omit<ReconcileAsdParams, 'scope' | 'scopeCache'> & {
	/** Scope to the instances under (a level) or being (an application) this element. Absent = all. */
	targetInstance?: Scl.Ref<ScopeContainerTag | 'Application'>
}

/** The roots `tx.lifecycle.update.asd` or `.ssd` wrote, each saying how it was written. */
export type WrittenApplications = {
	applications: AppliedInstance<'Application'>[]
	functions: AppliedFunction[]
}
