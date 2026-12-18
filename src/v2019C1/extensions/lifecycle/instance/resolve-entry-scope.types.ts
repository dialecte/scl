import type { SsdEvidence } from '../layers/topology/resolve-ssd-evidence.types'
import type { SsdScope } from '../layers/topology/resolve-ssd-scope.types'
import type { MatchKey } from '../scenario-policy.types'
import type { ScenarioPolicy } from '../scenario-policy.types'
import type { ScopeCache, ScopeMiss, TemplateScope } from './template-scope.types'
import type { Scl } from '@/v2019C1/config'
import type { Config } from '@/v2019C1/config'
import type { TopologyStructuralTag } from '@/v2019C1/constants'
import type {
	LifecycleScenario,
	SourceFunctionRef,
} from '@/v2019C1/extensions/lifecycle/contract.types'
import type * as Core from '@dialecte/core'

/** What an entry of a verb is asked, beside the verb: the source element it reconciles from, by the verb's tag. */
type EntryVerbParams =
	| { verb: 'fsd'; ref: SourceFunctionRef; operation: 'report' | 'apply' | 'update.fsd' }
	| { verb: 'asd'; ref: Scl.Ref<'Application'>; operation: 'report' | 'apply' | 'update.asd' }
	| {
			verb: 'ssd'
			/** None: the scope is read from the file. */
			ref: Scl.Ref<TopologyStructuralTag> | undefined
			operation: 'report' | 'apply' | 'update.ssd'
	  }

export type ResolveEntryScopeParams = EntryVerbParams & {
	sourceQuery: Core.Query<Config>
	/** Where a first placement lands. */
	anchor: Scl.Ref<Scl.ElementsOf>
	/** The one element the consumer started from; absent = every instance. */
	targetInstance: Scl.Ref<Scl.ElementsOf> | undefined
	scenario: LifecycleScenario | undefined
}

/** What an entry resolves once, and hands to the inner calls beside each other. */
export type EntryScope = {
	scope: TemplateScope
	scopeCache: ScopeCache
	/** An ssd target's evidence of its instances, read once here for the refusal: the report and the apply reuse it. */
	evidence?: SsdEvidence
}

/** What the verb's instances are under a scope: only a miss is asked of it. The ssd arm carries its evidence. */
export type FoundInstances = {
	miss: ScopeMiss | undefined
	evidence?: SsdEvidence
}

export type FindInstancesParams = {
	params: ResolveEntryScopeParams
	scope: TemplateScope
	scopeCache: Map<string, boolean>
	policy: ScenarioPolicy
	sourceUuid: string | undefined
	/** The ssd scope, read once at the entry. */
	ssdScope?: SsdScope
}

/** What the refusal of a template placed twice reads: the scope, the start, and the lineage key of the scenario. */
export type RefuseGroupPlacedTwiceParams = {
	sourceQuery: Core.Query<Config>
	ssdScope: SsdScope
	scope: TemplateScope
	scopeCache: ScopeCache
	matchKey: MatchKey
	operation: string
	targetInstance: Scl.Ref<Scl.ElementsOf> | undefined
}
