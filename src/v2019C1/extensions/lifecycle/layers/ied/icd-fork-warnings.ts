import { readProcessSectionWarning } from './process-section-warning'

import { readAttribute } from '@/v2019C1/helpers'

import type { ReadIcdForkWarningsParams } from './icd-fork-warnings.types'
import type { Config } from '@/v2019C1/config'
import type { ReportWarning } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type * as Core from '@dialecte/core'

/**
 * What a fork on an open ICD tells the consumer beyond its changes: the other file taken for a version by its device
 * only (`version-not-proven`, with the manufacturer and type the IED gives), and a process part the other file holds
 * (`process-section-not-placed`: the fork writes the IED and its Communication only). Nothing for a fork on another
 * document. One read of the open IED, one of the other file's root and LNodes.
 */
export async function readIcdForkWarnings(
	query: Core.Query<Config>,
	params: ReadIcdForkWarningsParams,
): Promise<ReportWarning[]> {
	const { sourceQuery, instance, version, fileType } = params
	if (fileType !== 'ICD') return []
	const process = await readProcessSectionWarning(sourceQuery, { fileType })
	const notProven = version === 'not-proven' ? [await versionNotProven(query, { instance })] : []
	return [...notProven, ...(process ? [process] : [])]
}

/** The warning naming the device the open ICD's IED describes. */
async function versionNotProven(
	query: Core.Query<Config>,
	params: Pick<ReadIcdForkWarningsParams, 'instance'>,
): Promise<ReportWarning> {
	const record = await query.any.getRecord(params.instance)
	const manufacturer = record
		? readAttribute({ record, name: 'manufacturer', defaults: 'none' })
		: ''
	const type = record ? readAttribute({ record, name: 'type', defaults: 'none' }) : ''
	return {
		code: 'version-not-proven',
		instance: params.instance,
		...(manufacturer ? { manufacturer } : {}),
		...(type ? { type } : {}),
	}
}
