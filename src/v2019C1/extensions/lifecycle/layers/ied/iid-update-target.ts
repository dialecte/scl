import { toDialecteError } from '@dialecte/core'

import { findInstancesByTemplateUuid } from '@/v2019C1/extensions/lifecycle/instance'
import { refuse } from '@/v2019C1/extensions/lifecycle/refusal'
import { IED_ROOT_TAG } from '@/v2019C1/extensions/lifecycle/source-root/source-root.constants'
import { readAttribute, readAttributes } from '@/v2019C1/helpers'

import type {
	CheckIidUpdateTargetParams,
	DeviceOf,
	NamedRecordParams,
	NotTheNamedIedParams,
	SameDeviceParams,
} from './iid-update-target.types'
import type { IedInstanceAnswer } from './resolve-ied-instance.types'
import type { Config } from '@/v2019C1/config'
import type { Refused } from '@/v2019C1/extensions/lifecycle/refusal.types'
import type * as Core from '@dialecte/core'
import type { AnyTrackedRecord } from '@dialecte/core'

/**
 * The IED of a project an update from an IID changes: the one the consumer names (`targetInstance`), verified to be the
 * IID's IED. An IID is the file of one IED of a project: its IED's uuid is that IED's, unless the file lost its uuids
 * (an import derives them from its content) or another project gave it its own.
 *  - the same uuid and the same name: `lineage` (an IID never renames the IED);
 *  - else, when no other IED of the project carries the IID's uuid, the same name and the same device (manufacturer and
 *    type equal, at least one given): `name`, the update starting from the IED named and keeping its uuids.
 *
 * Refused, as data:
 *  - `targetInstance` naming no IED, with `TARGET_INSTANCE_REQUIRED` (reason `not-an-instance`, `meta.named`);
 *  - another IED of the project carrying the IID's uuid (`other-ied`, `iedUuid`, `otherIedUuid`), another name, with
 *    the same uuid or not (`other-name`, `iedName`, `otherIedName`), another device or none to compare (`other-device`, `manufacturer`,
 *    `type`, `otherManufacturer`, `otherType`, each when given), with `NOT_A_VERSION_OF_FILE`.
 *
 * One read of the IED named; when the uuids differ, one of the project's IEDs by uuid and one of the IID's IED's device.
 */
export async function checkIidUpdateTarget(
	query: Core.Query<Config> | Core.Transaction<Config>,
	params: CheckIidUpdateTargetParams,
): Promise<IedInstanceAnswer | Refused> {
	const { targetInstance, uuid, iedName, matchKey, operation } = params
	const named = await namedRecord(query, { targetInstance })
	if (named?.tagName !== IED_ROOT_TAG)
		return refuse({
			code: 'TARGET_INSTANCE_REQUIRED',
			reason: 'not-an-instance',
			meta: { instances: [], named: targetInstance },
			detail: `${operation}: an IID updates the IED of the project it names, and ${targetInstance.tagName} ${targetInstance.id} is none`,
		})
	const namedUuid = readAttribute({ record: named, name: matchKey, defaults: 'none' }) || undefined
	const namedName = readAttribute({ record: named, name: 'name' })
	if (uuid && uuid === namedUuid) {
		if (namedName !== iedName)
			return notTheNamedIed({
				reason: 'other-name',
				meta: { iedName: namedName, otherIedName: iedName },
				operation,
			})
		return { instance: named, correlation: 'lineage' }
	}
	const [other] = await findInstancesByTemplateUuid(query, {
		tagName: IED_ROOT_TAG,
		sourceUuid: uuid,
		matchKey,
	})
	if (other)
		return notTheNamedIed({
			reason: 'other-ied',
			meta: { iedUuid: namedUuid, otherIedUuid: uuid },
			operation,
		})
	if (namedName !== iedName)
		return notTheNamedIed({
			reason: 'other-name',
			meta: { iedName: namedName, otherIedName: iedName },
			operation,
		})
	const device = deviceOf(readAttributes({ record: named, defaults: 'none' }))
	const sourceAttributes = await params.sourceQuery.getAttributes(params.iedRef)
	const otherDevice = deviceOf(sourceAttributes)
	if (!sameDevice({ device, otherDevice }))
		return notTheNamedIed({
			reason: 'other-device',
			meta: {
				manufacturer: device.manufacturer,
				type: device.type,
				otherManufacturer: otherDevice.manufacturer,
				otherType: otherDevice.type,
			},
			operation,
		})
	return { instance: named, correlation: 'name' }
}

/**
 * The element `targetInstance` names, `undefined` when it names none or one of another tag. One read; not
 * `findNamedRecords`, which resolves references by name, where the consumer names a record.
 */
async function namedRecord(
	query: Core.Query<Config> | Core.Transaction<Config>,
	params: NamedRecordParams,
): Promise<AnyTrackedRecord | undefined> {
	return query.any.getRecord(params.targetInstance).catch(function otherTag(error: unknown) {
		if (toDialecteError(error)?.key === 'ELEMENT_TAGNAME_MISMATCH') return undefined
		throw error
	})
}

/** The manufacturer and type of attributes, each when given. */
function deviceOf(attributes: { manufacturer?: string; type?: string }): DeviceOf {
	return {
		manufacturer: attributes.manufacturer || undefined,
		type: attributes.type || undefined,
	}
}

/**
 * One device: the same manufacturer and type, at least one of them given. Not `compareDeviceIdentity` (nor
 * `assertSameDevice`, built on it): it compares the Header file uuids first, which an IID never shares with its project.
 */
function sameDevice(params: SameDeviceParams): boolean {
	const { device, otherDevice } = params
	const given = device.manufacturer !== undefined || device.type !== undefined
	return (
		given && device.manufacturer === otherDevice.manufacturer && device.type === otherDevice.type
	)
}

/** `NOT_A_VERSION_OF_FILE` for one reason, with the entries of `meta` that hold a value. */
function notTheNamedIed(params: NotTheNamedIedParams): Refused {
	const { reason, meta, operation } = params
	const defined = Object.fromEntries(
		Object.entries(meta).filter((entry): entry is [string, string] => entry[1] !== undefined),
	)
	return refuse({
		code: 'NOT_A_VERSION_OF_FILE',
		reason,
		meta: { reason, ...defined },
		detail: `${operation}: the IID is not one of the IED of the project it names (${reason})`,
	})
}
