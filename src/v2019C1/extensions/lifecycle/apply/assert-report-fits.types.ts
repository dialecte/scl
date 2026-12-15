import type { Config } from '@/v2019C1/config'
import type { IedCollisions } from '@/v2019C1/extensions/lifecycle/contract.types'
import type { DiffReport, ReportTarget } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type * as Core from '@dialecte/core'

export type AssertReportCollisionsParams = {
	/** The report the placement was given, if any. */
	report: DiffReport | undefined
	/** What the placement does with a taken name, resolved. */
	collisions: IedCollisions
}

export type AssertReportLandingsParams = {
	/** The report the placement was given, if any. */
	report: DiffReport | undefined
	/** The landings and left-out the placement is asked, as a report records them. */
	asked: Pick<ReportTarget, 'connectionLandings' | 'leftOut'>
}

export type AssertReportBaseParams = {
	/** The report the update was given, if any. */
	report: DiffReport | undefined
	/** The base the update is given, if any. */
	baseQuery: Core.Query<Config> | undefined
}
