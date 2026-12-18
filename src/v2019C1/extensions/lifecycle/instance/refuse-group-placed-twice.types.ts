import type { SsdScope } from '../layers/topology/resolve-ssd-scope.types'
import type { MatchKey } from '../scenario-policy.types'
import type { ScopeCache, TemplateScope } from './template-scope.types'
import type { Scl, Config } from '@/v2019C1/config'
import type { AnyTrackedRecord } from '@dialecte/core'
import type * as Core from '@dialecte/core'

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

/** The instances of the units of a template under one level of the project, by the unit's lineage. */
export type InstancesOfLevel = {
	level: AnyTrackedRecord
	byLineage: Map<string, AnyTrackedRecord[]>
}

/** The records read so far, by id: a level and its ancestors are read once. */
export type RecordsRead = Map<string, AnyTrackedRecord | undefined>
