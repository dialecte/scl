import { ownershipOf } from './ied-ownership'
import { readMinRequestedScdNotMet } from './min-requested-scd-not-met'
import { readProcessSectionWarning } from './process-section-warning'
import { PROJECT_FORK_FILE_TYPES } from './resolve-ied-instance.constants'

import { OWNER_ATTRIBUTE } from '@/v2019C1/constants/attribute-names.constants'
import { IED_ROOT_TAG } from '@/v2019C1/extensions/lifecycle/source-root/source-root.constants'
import { readAttribute } from '@/v2019C1/helpers'

import type {
	ReadIcdForkWarningsParams,
	ReadIidUpdateWarningsParams,
} from './icd-fork-warnings.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { ReportWarning } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type * as Core from '@dialecte/core'

/**
 * What a fork tells the consumer beyond its changes:
 *  - on an open ICD: the other file taken for a version by its device only (`version-not-proven`, with the
 *    manufacturer and type the IED gives), and a process part the other file holds (`process-section-not-placed`: the
 *    fork writes the IED and its Communication only). One read of the open IED, one of the other file's root and LNodes;
 *  - an update of an IED of a project from an IID: see `readIidUpdateWarnings`.
 * Nothing for a fork on another document.
 */
export async function readIcdForkWarnings(
	query: Core.Query<Config>,
	params: ReadIcdForkWarningsParams,
): Promise<ReportWarning[]> {
	const { sourceQuery, instance, version, fileType } = params
	if (fileType && PROJECT_FORK_FILE_TYPES.has(fileType))
		return readIidUpdateWarnings(query, {
			sourceQuery,
			instance,
			fileType,
			projectFileUuid: params.projectFileUuid,
		})
	if (fileType !== 'ICD') return []
	const process = await readProcessSectionWarning(sourceQuery, { fileType })
	const notProven = version === 'not-proven' ? [await versionNotProven(query, { instance })] : []
	return [...notProven, ...(process ? [process] : [])]
}

/**
 * What an update of an IED of a project from an IID tells beside its changes: the IED's minimum project file the IID
 * does not name as the IED does (`min-requested-scd-not-met`); the engineering right or owner the IID names that the
 * project keeps its own of (`ied-ownership-taken`, never a change), an owner equal to the IED's own (an IED the project
 * received from the project owning it) being the project's, a partial right told whatever the owner; a process part the IID holds
 * (`process-section-not-placed`: the update writes the IED and its connections only). The IID's IED is read once,
 * shared by both; the IED's owner is read only when the IID names one.
 */
async function readIidUpdateWarnings(
	query: Core.Query<Config>,
	params: ReadIidUpdateWarningsParams,
): Promise<ReportWarning[]> {
	const { sourceQuery, instance, fileType } = params
	const [ied] = await sourceQuery.getRecordsByTagName(IED_ROOT_TAG)
	const process = await readProcessSectionWarning(sourceQuery, { fileType })
	if (!ied) return process ? [process] : []
	const sourceIed: Scl.Ref<'IED'> = { tagName: IED_ROOT_TAG, id: ied.id }
	const notMet = await readMinRequestedScdNotMet(query, {
		sourceQuery,
		sourceIed,
		instance,
		projectFileUuid: params.projectFileUuid,
	})
	const owner = readAttribute({ record: ied, name: OWNER_ATTRIBUTE, defaults: 'none' })
	const keptOwner = owner
		? await query.getAttribute(instance, { name: OWNER_ATTRIBUTE, defaults: 'none' })
		: undefined
	const ownership = await ownershipOf({
		ied,
		iedRef: sourceIed,
		destinationQuery: query,
		keptOwner,
	})
	return [
		...(notMet ? [notMet] : []),
		...(ownership ? [ownership.warning] : []),
		...(process ? [process] : []),
	]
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
