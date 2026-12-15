import { checkIedPlacement, checkIedSource } from './assert-ied-placement'
import { checkIcdVersion, checkIedVersion } from './assert-ied-version'
import { checkFrozenIed } from './frozen-ied'
import { checkIidUpdateTarget } from './iid-update-target'
import {
	FORKED_FILE_TYPES,
	PROJECT_FORK_FILE_TYPES,
	STARTED_FROM_FILE_TYPES,
	UPDATED_IED_FILE_TYPES,
} from './resolve-ied-instance.constants'

import { toRef } from '@dialecte/core/helpers'

import { findInstancesByTemplateUuid } from '@/v2019C1/extensions/lifecycle/instance'
import { isRefused, orThrowRefusal, refuse } from '@/v2019C1/extensions/lifecycle/refusal'
import { scenarioPolicy } from '@/v2019C1/extensions/lifecycle/scenario-policy'
import { readDocumentFileType } from '@/v2019C1/extensions/lifecycle/source-file-type'
import { IED_ROOT_TAG } from '@/v2019C1/extensions/lifecycle/source-root/source-root.constants'
import { findOwnProvenance } from '@/v2019C1/extensions/reference/query/provenance/find-own-provenance'
import { readAttribute } from '@/v2019C1/helpers'

import type {
	CheckVersionParams,
	ForkedIedParams,
	IedVersionAnswer,
	IedInstanceAnswer,
	NamedInstanceParams,
	ResolveIedInstanceParams,
	StartedFromAnswer,
	StartedFromParams,
	TargetInstanceRequiredParams,
	UpdatesProjectIedParams,
} from './resolve-ied-instance.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { Refused } from '@/v2019C1/extensions/lifecycle/refusal.types'
import type * as Core from '@dialecte/core'
import type { AnyTrackedRecord } from '@dialecte/core'

/**
 * What an IED operation of a scenario does, or why it is refused, before anything is read further: the IED of the
 * project it updates (`checkIedInstance`), refused when its engineering right freezes it (`checkFrozenIed`), or, when
 * the project holds none, the refusal of a first placement it does not offer (`assertIedPlacementOffered`). The one
 * decision `query.lifecycle.scenarioOf` and the IED verbs share: a verb throws its refusal, the query returns it.
 */
export async function checkIedScenario(
	query: Core.Query<Config>,
	params: ResolveIedInstanceParams,
): Promise<IedInstanceAnswer | Refused> {
	const answer = await checkIedInstance(query, params)
	if (isRefused(answer)) return answer
	if (answer.instance)
		return checkFrozenIed({ instance: answer.instance, operation: params.operation }) ?? answer
	const placement = await checkIedPlacement(query, params)
	return placement ?? answer
}

/**
 * `checkIedScenario`, its refusal thrown: the IED of the project the operation updates and how it was found
 * (`correlation`); `instance` is `undefined` for a placement.
 */
export async function resolveIedScenario(
	query: Core.Query<Config>,
	params: ResolveIedInstanceParams,
): Promise<IedInstanceAnswer> {
	const answer = await checkIedScenario(query, params)
	return orThrowRefusal(answer)
}

/**
 * The IED of the project a `template` update of a source IED reconciles, and how it was found:
 *  - `lineage`: the one `targetInstance` names among those carrying the source IED's uuid as their lineage, the only one
 *    when `targetInstance` names none;
 *  - `started-from`: else, the IED `targetInstance` names when the source is a file an update may start from
 *    (`STARTED_FROM_FILE_TYPES`, a device file whose uuids an import mints anew) and that IED is a real IED carrying a
 *    lineage whose own source files list a file of the source's type. Never found by its name: two IEDs placed from one
 *    file are each updated from one opened newer version.
 *
 * For a `fork` on an open ISD, the IED of the source IED's uuid; on an open ICD, the IED of that uuid, else of the
 * source IED's name, else the only IED (another version of the file updates it; `targetInstance` is not read). Into a
 * project, a fork from an IID naming `targetInstance` updates that IED, verified to be the IID's (`lineage` by its uuid,
 * `name` by its name and device, see `checkIidUpdateTarget`). `undefined` when the project holds none, for
 * `instantiate`, or for any other fork into a project (a first placement, see `assertIedPlacementOffered`).
 *
 * Refused, as data, before anything is read further:
 *  - a source an IED is not read from (`checkIedSource`);
 *  - a fork on an open ISD or ICD document of a file that is not a version of it, with `NOT_A_VERSION_OF_FILE`
 *    (`checkIedVersion`);
 *  - the IED of a file no IED is updated from found in the project, with `OPTION_NOT_AVAILABLE`
 *    (`meta: { option: 'source', value }`, the file type in lower case): an IED is updated from an ISD or an ICD;
 *  - several instances and `targetInstance` naming none of them, `targetInstance` naming an element that is neither an
 *    instance nor an IED an update starts from, or naming one while the project holds none, with
 *    `TARGET_INSTANCE_REQUIRED` (`meta: { instances, named? }`, reason `no-lineage` for a real IED of the file's type
 *    carrying no lineage, a copy of the device): an update changes the IED it starts from.
 */
async function checkIedInstance(
	query: Core.Query<Config> | Core.Transaction<Config>,
	params: ResolveIedInstanceParams,
): Promise<IedInstanceAnswer | Refused> {
	const { scenario, fileType, targetInstance, operation } = params
	const source = await checkIedSource(params)
	if (isRefused(source)) return source
	const { uuid, name } = source
	const openFileType = scenario === 'fork' ? await readDocumentFileType(query) : undefined
	const versionCheck =
		scenario === 'fork'
			? await checkVersion(query, {
					sourceQuery: params.sourceQuery,
					uuid,
					iedName: name,
					openFileType,
					operation,
				})
			: {}
	if (isRefused(versionCheck)) return versionCheck
	const { matchesInstances, matchKey, placementIdentity } = scenarioPolicy({ scenario })
	// a new IED is placed whatever the project holds
	if (!matchesInstances) return { instance: undefined }
	// a fork keeps the file's identity: on an open ISD, another version of it updates its IED (found by uuid, the
	// version check above proved it is there); into a project, a fork is a first placement
	if (placementIdentity === 'keep') {
		const forked = await forkedIed(query, { uuid, matchKey, iedName: name, openFileType })
		// into a project, an IID updates the IED the consumer names, verified to be its IED
		if (!forked.instance && targetInstance && updatesProjectIed({ fileType, openFileType })) {
			const target = await checkIidUpdateTarget(query, {
				sourceQuery: params.sourceQuery,
				iedRef: params.iedRef,
				operation,
				targetInstance,
				uuid,
				iedName: name,
				matchKey,
			})
			return isRefused(target) ? target : { ...target, updatesProjectIed: true }
		}
		return { ...forked, ...versionCheck }
	}
	const instances = await findInstancesByTemplateUuid(query, {
		tagName: IED_ROOT_TAG,
		sourceUuid: uuid,
		matchKey,
	})
	if (instances.length > 0) {
		if (!fileType || !UPDATED_IED_FILE_TYPES.has(fileType)) return sourceNotUpdated(params)
		const named = namedInstance({ instances, targetInstance })
		if (named) return { instance: named, correlation: 'lineage' }
	}
	// no lineage names it: the IED the update starts from, for a file whose uuids an import mints anew
	if (targetInstance) {
		const started = await startedFrom(query, { targetInstance, fileType, matchKey })
		if (started === 'no-lineage')
			return targetInstanceRequired({ ...params, instances, reason: 'no-lineage' })
		if (started) return { instance: started.instance, correlation: 'started-from' }
	}
	// an update started from an IED the template placed none of: no version of what that IED came from
	if (instances.length === 0) {
		if (!targetInstance) return { instance: undefined }
		return targetInstanceRequired({ ...params, instances, reason: 'no-instance' })
	}
	return targetInstanceRequired({
		...params,
		instances,
		reason: targetInstance ? 'not-an-instance' : 'several-instances',
	})
}

/** Whether a fork from a file of `fileType` updates an IED of a project: an IID, the open document no ISD nor ICD. */
function updatesProjectIed(params: UpdatesProjectIedParams): boolean {
	const { fileType, openFileType } = params
	if (!fileType || !PROJECT_FORK_FILE_TYPES.has(fileType)) return false
	return !openFileType || !FORKED_FILE_TYPES.has(openFileType)
}

/**
 * Whether an IED update starts from the IED the consumer names, its elements paired by their keys: from a device file
 * without lineage (`started-from`), or from an IID whose IED carries another uuid (`name`).
 */
export function startsFromNamedIed(params: Pick<IedInstanceAnswer, 'correlation'>): boolean {
	return params.correlation === 'started-from' || params.correlation === 'name'
}

/** The instance the update starts from among those carrying the source IED's lineage: the one named, else the only one. */
function namedInstance(params: NamedInstanceParams): AnyTrackedRecord | undefined {
	const { instances, targetInstance } = params
	if (targetInstance) return instances.find((instance) => instance.id === targetInstance.id)
	return instances.length === 1 ? instances[0] : undefined
}

/**
 * The IED an update from a device file starts from when no lineage names the source's IED: the IED `targetInstance`
 * names, listing a file of the source's type among its own source files (a device file: a real IED), carrying a
 * lineage; `no-lineage` when it carries none (a copy of the device); `undefined` for any other element or source. One
 * read of the IED, valid in a transaction.
 */
async function startedFrom(
	query: Core.Query<Config> | Core.Transaction<Config>,
	params: StartedFromParams,
): Promise<StartedFromAnswer> {
	const { targetInstance, fileType, matchKey } = params
	if (!fileType || !STARTED_FROM_FILE_TYPES.has(fileType)) return undefined
	const record = await query.any.getRecord(targetInstance)
	if (record?.tagName !== IED_ROOT_TAG) return undefined
	const provenance = await findOwnProvenance(query, { element: record })
	const fileTypes = provenance.map(({ reference }) =>
		readAttribute({
			record: reference,
			name: 'fileType' satisfies Scl.AttributesOf<'SclFileReference'>,
			defaults: 'none',
		}),
	)
	// a device file of the source's type among its own source files: a real IED
	if (!fileTypes.includes(fileType)) return undefined
	const lineage = readAttribute({ record, name: matchKey, defaults: 'none' })
	return lineage ? { instance: record } : 'no-lineage'
}

/** The refusal of an update from a file no IED is updated from. */
function sourceNotUpdated(params: ResolveIedInstanceParams): Refused {
	const { fileType, operation } = params
	return refuse({
		code: 'OPTION_NOT_AVAILABLE',
		reason: 'source-not-updated',
		meta: { option: 'source', value: (fileType ?? 'unknown').toLowerCase() },
		detail: `${operation}: an IED is updated from a template ISD or an ICD, not from ${fileType ?? 'a file of unknown type'}`,
	})
}

/** The refusal of an update that does not start from one IED it may update. */
function targetInstanceRequired(params: TargetInstanceRequiredParams): Refused {
	const { instances, targetInstance, operation, reason } = params
	return refuse({
		code: 'TARGET_INSTANCE_REQUIRED',
		reason,
		meta: {
			instances: instances.map((instance) => toRef(instance)),
			...(targetInstance ? { named: targetInstance } : {}),
		},
		detail: `${operation}: the project holds ${instances.length} IED(s) placed from the template, and the update starts from none it may update (${reason})`,
	})
}

/**
 * The version check of a fork: on an open ISD the Header uuids and the IED's, on an open ICD the file or the device, on a
 * project none (a fork there is a first placement). `{ version: 'not-proven' }` for an ICD known by its device only.
 */
async function checkVersion(
	query: Core.Query<Config> | Core.Transaction<Config>,
	params: CheckVersionParams,
): Promise<Refused | IedVersionAnswer> {
	const { sourceQuery, uuid, iedName, openFileType, operation } = params
	const check = { sourceQuery, otherIedUuid: uuid, iedName, operation, openFileType }
	if (openFileType === 'ICD') {
		const icd = await checkIcdVersion(query, check)
		if (isRefused(icd)) return icd
		return icd.version === 'not-proven' ? { version: 'not-proven' } : {}
	}
	return (await checkIedVersion(query, check)) ?? {}
}

/**
 * The IED of an open ISD or ICD a fork of another version of it updates: the one carrying the source IED's uuid. An ICD
 * holds one IED, whose uuid is optional: without that uuid, the one named like the source's, else its only IED, which
 * the update starts from (`started-from`). `{}` when the document holds none, or is no ISD nor ICD.
 */
async function forkedIed(
	query: Core.Query<Config> | Core.Transaction<Config>,
	params: ForkedIedParams,
): Promise<IedInstanceAnswer> {
	const { openFileType, iedName } = params
	if (!openFileType || !FORKED_FILE_TYPES.has(openFileType)) return { instance: undefined }
	const [instance] = await findInstancesByTemplateUuid(query, {
		tagName: IED_ROOT_TAG,
		sourceUuid: params.uuid,
		matchKey: params.matchKey,
	})
	if (instance || openFileType !== 'ICD') return { instance }
	const ieds = await query.getRecordsByTagName(IED_ROOT_TAG)
	const pinned =
		ieds.find((ied) => readAttribute({ record: ied, name: 'name' }) === iedName) ??
		(ieds.length === 1 ? ieds[0] : undefined)
	return pinned ? { instance: pinned, correlation: 'started-from' } : { instance: undefined }
}
