import type { Config, Scl } from '@/v2019C1/config'
import type { DiffReport } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type * as Core from '@dialecte/core'

/** What the scan of a committed report reads: the report as the verb returned it and the document it was committed to. */
export type MissingAppliedRefsParams = {
	query: Core.Query<Config>
	report: Pick<DiffReport, 'instances' | 'mappings'>
}

/** A holder of an `appliedRef` in a report: where it sits, what it is, the source it stands for and the record it names. */
export type AppliedRefHolder = {
	where: string
	tagName: string
	sourceId: string
	applied: Scl.Ref<Scl.ElementsOf>
}

/** What the scan found: how many holders carry an `appliedRef`, and the lines of those naming a missing record. */
export type AppliedRefScan = {
	scanned: number
	missing: string[]
}
