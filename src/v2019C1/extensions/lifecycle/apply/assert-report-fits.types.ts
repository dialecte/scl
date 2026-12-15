import type { ReportTarget } from '@/v2019C1/extensions/lifecycle/engine/diff.types'

export type AssertReportTargetParams = {
	/** The target the report was made for; absent when the report carries none. */
	made: ReportTarget | undefined
	/** The target asked, as `reportTargetOf` reads it. */
	asked: ReportTarget
}
