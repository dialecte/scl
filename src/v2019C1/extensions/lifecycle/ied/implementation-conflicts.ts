import { createDataflowContext } from '@/v2019C1/extensions/dataflow/query/dataflow-context'
import { readSpecificationPairs } from '@/v2019C1/extensions/lifecycle/layers/ied/read-specification-pairs'
import {
	findSpecificationMismatches,
	specificationConflictOf,
} from '@/v2019C1/extensions/lifecycle/layers/ied/specification-satisfaction'

import type {
	ImplementationConflictsParams,
	ProjectImplementationConflicts,
} from './implementation-conflicts-query.types'
import type { Config } from '@/v2019C1/config'
import type { SpecificationConflict } from '@/v2019C1/extensions/lifecycle/layers/ied/implementation-conflicts.types'
import type * as Core from '@dialecte/core'

/**
 * The LNodes of the project as it stands whose implementing logical node does not satisfy what they specify, the
 * binding kept, in document order of the LNode. An LNode bound to a logical node of a real IED is checked against it:
 * the class its specified naming keeps (`LNodeSpecNaming@sLnClass`), the data its `DOS` / `SDS` / `DAS` name in the
 * type of the logical node each resolves to, the data objects its specified type requires (its own `lnType`, else the
 * type of the specification IED's logical node its specified naming names). An LNode on no IED is checked for the data
 * a mapping (its own, or the one of a DOS or SDS above it) implements in a real IED only; one bound to a specification
 * IED's logical node is not checked, nor is data mapped into one. Given an IED, only the LNodes it implements wholly or
 * by their data; one the document does not hold lists nothing. Information only, nothing decided; an IED update report
 * lists the conflicts it brings, with their groups (`report.implementationConflicts`). A fixed number of reads,
 * whatever the number of LNodes.
 *
 * @intent which LNodes no longer match their specification, LNode spec vs implementing LN check, specified class or data missing from the LN type, implementation conflicts of the project
 *
 * @example
 * const { specifications } = await doc.query.lifecycle.implementationConflicts({ iedRef: { tagName: 'IED', id: iedId } })
 * specifications.flatMap((conflict) => conflict.mismatches) // → [{ kind: 'data-missing', data, logicalNode, dataPath: ['Pos'] }]
 */
export async function implementationConflicts(
	query: Core.Query<Config>,
	params: ImplementationConflictsParams = {},
): Promise<ProjectImplementationConflicts> {
	const { iedRef } = params
	const context = createDataflowContext(query)
	const { pairs, logicalNodes, types } = await readSpecificationPairs({
		context,
		keep: iedRef
			? (reached) => reached.some((logicalNode) => logicalNode.ied.id === iedRef.id)
			: undefined,
	})
	if (!types) return { specifications: [] }
	const specifications = pairs.flatMap(function conflictOf(pair): SpecificationConflict[] {
		const mismatches = findSpecificationMismatches({ pair, logicalNodes, specifiedTypes: types })
		return mismatches.length > 0 ? [specificationConflictOf({ pair, mismatches })] : []
	})
	return { specifications }
}
