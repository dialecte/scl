import { leftOutRefIds } from '@/v2019C1/extensions/lifecycle/engine/decide'
import { allGroups } from '@/v2019C1/extensions/lifecycle/engine/diff'
import { throwRefusal } from '@/v2019C1/extensions/lifecycle/refusal'

import type { AssertNoFunctionLeftOutParams } from './copy.types'

/**
 * Refuse a copy from another document leaving out a function its Application composes, with `OPTION_NOT_AVAILABLE`
 * (`meta: { option: 'leave-out', value: 'Function', sourceId }`): the function left out is nowhere in the document the
 * copy is pasted into, so what the copy names of it would name nothing. Read from the consumer's decisions on the report's
 * groups; nothing without decisions, and nothing for a copy inside one document (the original is there).
 */
export function assertNoFunctionLeftOut(params: AssertNoFunctionLeftOutParams): void {
	const { functionRefs, report, decisions, operation } = params
	if (!decisions || decisions.size === 0) return
	const { sourceIds } = leftOutRefIds({ groups: allGroups(report), decisions })
	if (sourceIds.size === 0) return
	const leftOut = functionRefs.find((ref) => sourceIds.has(ref.id ?? ''))
	if (!leftOut) return
	return throwRefusal({
		code: 'OPTION_NOT_AVAILABLE',
		reason: 'copy-not-offered',
		meta: { option: 'leave-out', value: 'Function', sourceId: leftOut.id },
		detail: `${operation}: a copy from another document leaves out none of the functions it composes ("${leftOut.id}")`,
	})
}
