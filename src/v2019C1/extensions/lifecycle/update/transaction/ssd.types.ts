import type { WrittenApplications } from './asd.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { TopologyStructuralTag } from '@/v2019C1/constants'
import type { KeepNameTypesFrom } from '@/v2019C1/extensions/data-model/transaction'
import type { AppliedInstance } from '@/v2019C1/extensions/lifecycle/apply/apply.types'
import type {
	IedCollisions,
	InputProposals,
	LifecycleScenario,
	TakeOvers,
} from '@/v2019C1/extensions/lifecycle/contract.types'
import type {
	DecisionGroup,
	DecisionMap,
	DiffReport,
} from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { PlaceholderLineages } from '@/v2019C1/extensions/lifecycle/engine/placeholder-lineages.types'
import type { RemovalBase } from '@/v2019C1/extensions/lifecycle/engine/removal-base.types'
import type { TargetInstances } from '@/v2019C1/extensions/lifecycle/instance'
import type { SsdScopeUnit } from '@/v2019C1/extensions/lifecycle/layers/topology/resolve-ssd-scope.types'
import type { DecisionMappings } from '@/v2019C1/extensions/lifecycle/mapping'
import type { SclFileType } from '@/v2019C1/extensions/reference/transaction'
import type * as Core from '@dialecte/core'

/** What `tx.lifecycle.update.ssd` takes. */
export type UpdateSsdParams = {
	sourceQuery: Core.Query<Config>
	/** The element of the SSD the consumer names; none: read from the file (see `resolveSsdScope`). */
	scopeRef?: Scl.Ref<TopologyStructuralTag>
	targetParent: Scl.Ref<Scl.ElementsOf>
	scenario?: LifecycleScenario
	/** The previous revision of the file, for a fork: see {@link LifecycleRevisionBase}. Refused by another scenario. */
	baseQuery?: Core.Query<Config>
	/** What tells a dropped element from the project's own, when the caller read it already (once per apply). */
	removalBase?: RemovalBase
	/** The lineages a reference of the project may pair by name on: see `PlaceholderLineages`. */
	placeholderLineages?: PlaceholderLineages
	report?: DiffReport
	decisions?: DecisionMap
	keepNameTypesFrom?: KeepNameTypesFrom
	/**
	 * Scope the frame and primaries to a target, its structural descendants, or its containing frame; a list scopes to
	 * their union and an empty list scopes to none. Absent = all.
	 */
	targetInstance?: TargetInstances
	/** The consumer's choices for the shared elements the applications refer to. */
	decisionMappings?: DecisionMappings
	/** What a carried IED whose name the project holds does on a first placement: see `IedCollisions`. */
	collisions?: IedCollisions
	/** Which inputs of the carried IEDs the report proposes are bound: see `InputProposals`. Default `'none'`. */
	inputProposals?: InputProposals
	/** The values the project keeps that the consumer takes the template's for (`Resolution.takeOver`). */
	takeOver?: TakeOvers
	/** The type of file the template is, as the report read it: recorded in the provenance. Default `SSD`. */
	fileType?: SclFileType
}

/** What `update.ssd` wrote: its applications and functions, and the IEDs a first placement carried. */
export type WrittenSsd = WrittenApplications & { ieds: AppliedInstance<'IED'>[] }

/** What a first placement of `update.ssd` takes: its params, and the unit of the scope it places. */
export type PlaceFirstTimeParams = UpdateSsdParams & { scopeUnit: SsdScopeUnit }

/** What `acceptedCarriedIeds` takes: the report's groups and the consumer's decisions. */
export type AcceptedCarriedIedsParams = {
	groups: DecisionGroup[]
	decisions: DecisionMap
}
