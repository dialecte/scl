import type { Config } from '@/v2019C1/config'
import type { DiffReport } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type * as Core from '@dialecte/core'

export type ReportImplementationConflictsParams = {
	/** The report as it is decided, its groups listed. */
	report: DiffReport
	/** The newer file. */
	sourceQuery: Core.Query<Config>
}

/**
 * A logical node of the project the update writes another class or type for, as the newer file gives them: `lnClass`
 * when it changes, `lnType` (the newer file's type id, absent when it names none) when its type's content changes;
 * and the group bringing it.
 */
export type WrittenLogicalNode = {
	lnClass?: string
	lnType?: { after: string | undefined }
	groupId: string
}
