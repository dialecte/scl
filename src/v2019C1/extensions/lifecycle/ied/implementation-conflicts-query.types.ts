import type { Scl } from '@/v2019C1/config'
import type { ImplementationConflicts } from '@/v2019C1/extensions/lifecycle/layers/ied/implementation-conflicts.types'

export type ImplementationConflictsParams = {
	/** Only the LNodes implemented (wholly or by their data) by logical nodes of this IED. Absent: every IED. */
	iedRef?: Scl.Ref<'IED'>
}

/** The LNodes of the project as it stands whose implementation does not satisfy their specification, without groups. */
export type ProjectImplementationConflicts = Pick<ImplementationConflicts, 'specifications'>
