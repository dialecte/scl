import type { PLACEMENT_CUT_WARNING_CODES } from './placement-references.constants'
import type { Config, Scl } from '@/v2019C1/config'
import type { ExtractWarning } from '@/v2019C1/extensions/lifecycle/extract/transaction/extract.types'
import type { ReferencePlan } from '@/v2019C1/extensions/lifecycle/layers/reference-closure/reference-closure.types'
import type { SclFileType } from '@/v2019C1/extensions/reference/transaction'
import type * as Core from '@dialecte/core'

export type PlanPlacementReferencesParams = {
	sourceQuery: Core.Query<Config>
	/** The project the IED joins: where an IED its references name is held or not. */
	destinationQuery: Core.Query<Config>
	/** The IED of the source file placed. */
	iedRef: Scl.Ref<'IED'>
	/** The type of file the source is: its policy, if any. */
	fileType: SclFileType | undefined
}

/** What a reference cut of a placed IED tells, as the report lists it. */
export type PlacementCutWarning = Extract<
	ExtractWarning,
	{ code: (typeof PLACEMENT_CUT_WARNING_CODES)[number] }
>

/** A placed IED's reference cut: what it leaves out, the edits it makes, what it tells. */
export type PlacementCut = Omit<ReferencePlan, 'warnings'> & {
	warnings: readonly PlacementCutWarning[]
}
