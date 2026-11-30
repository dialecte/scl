import type { Config, Scl } from '@/v2019C1/config'
import type { TopologyStructuralTag } from '@/v2019C1/constants'
import type { KeepNameTypesFrom } from '@/v2019C1/extensions/data-model/transaction'
import type {
	IedCollisions,
	LifecycleScenario,
} from '@/v2019C1/extensions/lifecycle/contract.types'
import type { CollisionOverrides } from '@/v2019C1/extensions/lifecycle/engine/decide.types'
import type { PlaceholderLineages } from '@/v2019C1/extensions/lifecycle/engine/placeholder-lineages.types'
import type { InputBindings } from '@/v2019C1/extensions/lifecycle/layers/ied/place-carried-ieds.types'
import type { SsdScope } from '@/v2019C1/extensions/lifecycle/layers/topology/resolve-ssd-scope.types'
import type { DecisionMappings } from '@/v2019C1/extensions/lifecycle/mapping'
import type { SSD_TEMPLATE_FILE_TYPES } from '@/v2019C1/extensions/lifecycle/report/report-target.constants'
import type { ScenarioPolicy } from '@/v2019C1/extensions/lifecycle/scenario-policy.types'
import type * as Core from '@dialecte/core'

export type SsdParams = {
	sourceQuery: Core.Query<Config>
	/**
	 * The element of the SSD to instantiate: a named level is the scope, the `TEMPLATE` scaffolding is walked down to
	 * the one unit it holds. None: read from the file. Several units and none chosen: `SSD_SCOPE_AMBIGUOUS`.
	 */
	scopeRef?: Scl.Ref<TopologyStructuralTag>
	/** Target parent the SSD content is instantiated under (e.g. a project Bay). */
	targetParent: Scl.Ref<Scl.ElementsOf>
	/**
	 * The scenario the placement is made for: `instantiate` (default) places a new instance — a uuid of its own, the
	 * template's as its lineage, its provenance; `fork` places the file's elements as they are — their uuids, no
	 * provenance of their own; `template` places as `instantiate`.
	 */
	scenario?: LifecycleScenario
	/** User-edited values per source element id (full track); drives collision override. */
	overrides?: CollisionOverrides
	/** Type-dedup name authority, forwarded to `importTypes`. Default `'target'`. */
	keepNameTypesFrom?: KeepNameTypesFrom
	/** The consumer's choices for the shared elements the applications refer to. */
	decisionMappings?: DecisionMappings
	/**
	 * The source elements the consumer left out (record ids): a level and what it holds, an
	 * application, a function. Nothing left out: the whole scope is placed.
	 */
	leftOut?: ReadonlySet<string>
	/**
	 * The IEDs of the template placed with the scope (see `readScopeBoundIeds`), in document order. Absent: every IED the
	 * scope's LNodes are bound to or specified on. A fork places none.
	 */
	ieds?: readonly Scl.Ref<'IED'>[]
	/** The inputs of those IEDs from IEDs not carried the consumer binds, by input. Absent: none bound. */
	inputBindings?: InputBindings
	/** What a carried IED whose name the project holds does: see `IedCollisions`. */
	collisions?: IedCollisions
	/** The type of file the template is, recorded in the document's and each carried IED's provenance. Default `SSD`. */
	fileType?: SsdTemplateFileType
	/** The lineages a reference of the project may pair by name on: see `PlaceholderLineages`. */
	placeholderLineages?: PlaceholderLineages
}

export type SsdResult = {
	/** The SSD scope root that was instantiated (source-side ref). */
	scopeRef: Scl.Ref<TopologyStructuralTag>
	/**
	 * Each source record and the copy made of it, for everything the operation cloned: the reproduced
	 * frame, the placed Functions and Applications, and the cross-cutting satellites carried with them.
	 */
	cloneMappings: Scl.CloneMapping[]
	/** The IEDs the scope carried, as placed in the project. */
	ieds: Scl.Ref<'IED'>[]
}

export type ReadPlacedIedsParams = SsdParams & {
	/** The policy of the scenario the placement is made for. */
	policy: ScenarioPolicy
	/** The scope the placement resolved. */
	scope: SsdScope
	/** The root of the project the IEDs are placed under. */
	projectRoot: Scl.Ref<'SCL'>
}

/** A type of file a substation template is placed from: one of `SSD_TEMPLATE_FILE_TYPES`. */
export type SsdTemplateFileType = (typeof SSD_TEMPLATE_FILE_TYPES)[number]
