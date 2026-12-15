import { BAY1_P1 } from '../connection-landings-test-steps.constants'
import { reportOrFail } from '../ied-template-base-test-steps'

import { toDialecteError } from '@dialecte/core'

import { onlyIed, projectRoot } from '@/v2019C1/extensions/lifecycle/apply/ied-placement-test-steps'

import type {
	UpdateGivenReportOutcome,
	UpdateGivenReportParams,
} from './connection-update-report-target-test-steps.types'

/** The project's BAY2_P1, the other placement of the same ICD. */
export const BAY2_P1 = { tagName: 'IED', id: 'bay2-p1' } as const

/**
 * The report of the update of the case's ICD made with `made`, then `tx.lifecycle.update.ied` asked with `asked`
 * and that report: what refuses it, and how many operations are staged once it has answered.
 */
export async function updateIedGivenReport(
	params: UpdateGivenReportParams,
): Promise<UpdateGivenReportOutcome> {
	const { target, sourceQuery, made, asked } = params
	const iedRef = await onlyIed({ sourceQuery })
	const anchor = await projectRoot(target.query)
	const report = await reportOrFail(
		target.query.lifecycle.report({
			verb: 'ied',
			sourceQuery,
			ref: iedRef,
			anchor,
			...made,
			targetInstance: made.targetInstance ?? BAY1_P1,
		}),
	)
	return target.transaction(async function updateTheIed(tx) {
		const refusal = await tx.lifecycle.update
			.ied({
				sourceQuery,
				iedRef,
				anchor,
				fileType: 'ICD',
				report,
				...asked,
				targetInstance: asked.targetInstance ?? BAY1_P1,
			})
			.then(
				() => undefined,
				(error: unknown) => toDialecteError(error),
			)
		return { refusal, staged: tx.getStagedOperations().length }
	})
}
