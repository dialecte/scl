import type { UpdateParams } from '../connection-landings-test-steps.types'
import type { Scl } from '@/v2019C1/config'
import type { DialecteError } from '@dialecte/core'

/** What a report is made with, or what an update is asked, beside the source and the anchor. */
export type TargetOptions = UpdateParams['options'] & {
	/** Default: BAY1_P1. */
	targetInstance?: Scl.Ref<'IED'>
	scenario?: 'template' | 'fork'
}

export type UpdateGivenReportParams = Pick<UpdateParams, 'target' | 'sourceQuery'> & {
	/** What the report is made with. */
	made: TargetOptions
	/** What the update is asked. */
	asked: TargetOptions
}

/** What came of an update given a report: the refusal, else undefined, and the operations staged by then. */
export type UpdateGivenReportOutcome = {
	refusal: DialecteError | undefined
	staged: number
}
