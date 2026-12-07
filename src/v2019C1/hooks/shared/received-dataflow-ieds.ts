import { isOwnProjectIed } from './own-project'

import {
	DATAFLOW_ENGINEERING_RIGHT,
	ENGINEERING_RIGHT_ATTRIBUTE,
	FIXED_ENGINEERING_RIGHT,
	NAME_ATTRIBUTE,
} from '@/v2019C1/constants/attribute-names.constants'
import { IED_TAG } from '@/v2019C1/constants/element-tags.constants'
import { readAttribute } from '@/v2019C1/helpers'

import type { FixedIed, IedRightsRead } from './fixed-ied-writes.types'
import type { GuardReads } from './guard-reads.types'
import type { AnyRawRecord } from '@dialecte/core'

/**
 * Whether an IED was received from another project with the `dataflow` engineering right: its right is `dataflow`
 * and its `owner` names a project other than the one holding the document (none names the holder).
 */
export function isReceivedDataflowIed(params: {
	ied: AnyRawRecord
	projectId: string | undefined
}): boolean {
	const { ied, projectId } = params
	const right = readAttribute({ record: ied, name: ENGINEERING_RIGHT_ATTRIBUTE, defaults: 'none' })
	return right === DATAFLOW_ENGINEERING_RIGHT && !isOwnProjectIed({ ied, projectId })
}

/**
 * The IEDs a commit guards, as the reader stands, from one lookup of the IEDs holding either right: those with the `fix`
 * engineering right, and those received from another project with `dataflow` ({@link isReceivedDataflowIed}); and
 * among both, those received from another project (`received`: their `owner` names another project). The Header is
 * read only when one of them names an owner; the reads given answer it once ({@link GuardReads}).
 */
export async function readGuardedIedRights(reads: GuardReads): Promise<IedRightsRead> {
	const ieds = await reads.query.findByAttributes({
		tagName: IED_TAG,
		attributes: {
			[ENGINEERING_RIGHT_ATTRIBUTE]: [FIXED_ENGINEERING_RIGHT, DATAFLOW_ENGINEERING_RIGHT],
		},
	})
	const fix = ieds.filter((ied) => rightOf({ ied }) === FIXED_ENGINEERING_RIGHT)
	const withDataflow = ieds.filter((ied) => rightOf({ ied }) === DATAFLOW_ENGINEERING_RIGHT)
	const projectId = ieds.some((ied) => !isOwnProjectIed({ ied, projectId: undefined }))
		? await reads.projectId()
		: undefined
	const received = ieds.filter((ied) => !isOwnProjectIed({ ied, projectId }))
	return {
		fix: new Map(fix.map((ied) => guardedEntry({ ied }))),
		dataflow: new Map(
			withDataflow
				.filter((ied) => isReceivedDataflowIed({ ied, projectId }))
				.map((ied) => guardedEntry({ ied })),
		),
		received: new Map(received.map((ied) => guardedEntry({ ied }))),
	}
}

function rightOf(params: { ied: AnyRawRecord }): string {
	return readAttribute({ record: params.ied, name: ENGINEERING_RIGHT_ATTRIBUTE, defaults: 'none' })
}

function guardedEntry(params: { ied: AnyRawRecord }): [string, FixedIed] {
	const { ied } = params
	const name = readAttribute({ record: ied, name: NAME_ATTRIBUTE, defaults: 'none' })
	return [ied.id, { tagName: IED_TAG, id: ied.id, name }]
}
