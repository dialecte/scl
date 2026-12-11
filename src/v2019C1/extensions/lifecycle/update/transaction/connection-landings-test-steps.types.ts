import type { Config } from '@/v2019C1/config'
import type { DecisionGroup } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { ConnectionLandings } from '@/v2019C1/extensions/lifecycle/layers/ied/connection-landings.types'
import type { SclTest } from '@/v2019C1/test'
import type * as Core from '@dialecte/core'

/** What the update is asked about the connections of the source, by the access point each one connects. */
export type LandingChoices = {
	/** The source connection of this access point lands on the project's subnetwork of this name. */
	landedOn?: Record<string, string>
	/** The source connection of this access point lands on a subnetwork the placement adds under this name. */
	created?: Record<string, string>
	/** Record ids no document holds, passed in `leftOut` beside the others. */
	unknownLeftOut?: string[]
	/** The source connections of these access points are left out. */
	leftOut?: string[]
}
export type UpdateParams = {
	target: NonNullable<SclTest.ActParams<SclTest.BaseXmlTestCase>['target']>
	/** The imported ICD, the one the options' connection ids are read in. */
	sourceQuery: Core.Query<Config>
	/** The options the verb is also given: the landings and the left-out, when the case has any. */
	options: { connectionLandings?: ConnectionLandings; leftOut?: ReadonlySet<string> }
}

/** The decision of a group: accepted, or skipped. */
export type GroupDecider = (group: DecisionGroup) => 'accept' | 'skip'
