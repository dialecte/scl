import { PLACED_IED_REFERENCE_POLICIES } from './ied-placement.constants'
import { PLACEMENT_CUT_WARNING_CODES } from './placement-references.constants'

import { planReferences } from '@/v2019C1/extensions/lifecycle/layers/reference-closure/plan-references'

import type {
	PlacementCut,
	PlacementCutWarning,
	PlanPlacementReferencesParams,
} from './placement-references.types'
import type { ExtractWarning } from '@/v2019C1/extensions/lifecycle/extract/transaction/extract.types'

/**
 * The cut of the references an IED placed from a file makes to other IEDs, by the policy of its file type
 * (`PLACED_IED_REFERENCE_POLICIES`: an IID's IED keeps those to an IED the project holds, loses those to one it does not
 * hold); `undefined` for a file whose IED is placed with its references as they are. The report and the apply read the
 * same plan, against the project the IED joins.
 */
export async function planPlacementReferences(
	params: PlanPlacementReferencesParams,
): Promise<PlacementCut | undefined> {
	const { sourceQuery, destinationQuery, iedRef, fileType } = params
	const policy = fileType ? PLACED_IED_REFERENCE_POLICIES[fileType] : undefined
	if (!policy) return undefined
	const plan = await planReferences({
		roots: [{ ref: iedRef, depth: 'whole' }],
		sourceQuery,
		destinationQuery,
		policy,
	})
	return { ...plan, warnings: plan.warnings.filter(isPlacementCutWarning) }
}

/** Whether a warning of the cut is one its IED families tell (every one, for an IED root). */
function isPlacementCutWarning(warning: ExtractWarning): warning is PlacementCutWarning {
	return (PLACEMENT_CUT_WARNING_CODES as readonly string[]).includes(warning.code)
}
