import type { Scl } from '@/v2019C1/config'
import type { LifecycleScenario } from '@/v2019C1/extensions/lifecycle/contract.types'
import type { DiffReport } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'

export type ForkTestCase = SclTest.BaseXmlTestCase & {
	targetXml: string
	/** The application of the newer revision, by its uuid. */
	applicationUuid: string
	/** Where the fork starts in the project, by the bay's uuid or record id. */
	anchor: { uuid: string } | { id: string }
	/** The report instances matched in the project, by their uuid (none: a first placement), sorted. */
	expectedInstances: (string | undefined)[]
	/** The groups of the report, `<change> <tag>`, sorted. */
	expectedGroups: string[]
	/** The companions the groups carry, `<change> <tag>`, sorted, when the case says. */
	expectedCompanions?: string[]
	/** The previous revision of the file, given to the first fork as its base. */
	baseXml?: string
	/** Then forked again in turn: from this revision (or the source as it stands), given this base. */
	nextForks?: { sourceXml?: string; baseXml?: string }[]
	/** The elements, by uuid, the project holds again as before the forks, whole. */
	expectedAsBefore?: string[]
	/** The scenario of the update, when the case is not a fork. */
	scenario?: Exclude<LifecycleScenario, 'fork'>
	/** The one bay the update is scoped to, by record id, when the case says. */
	targetInstance?: string
}

export type ReadInstanceUuidsParams = {
	query: Scl.Query
	report: DiffReport
}

export type LifecycleFromParams = {
	sourceQuery: Scl.Query
	/** The previous revision, given as the base; absent: none is given. */
	baseQuery: Scl.Query | undefined
}
