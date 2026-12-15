import type { ResolveIedInstanceParams } from './resolve-ied-instance.types'
import type { Scl } from '@/v2019C1/config'
import type { NotAVersionReason } from '@/v2019C1/extensions/lifecycle/layers/ied/assert-ied-version.types'
import type { MatchKey } from '@/v2019C1/extensions/lifecycle/scenario-policy.types'

/**
 * The IID's IED (its uuid and name as the caller read them; its manufacturer and type read here once, only when the
 * uuids differ and the names are equal) and the IED of the project the consumer names.
 */
export type CheckIidUpdateTargetParams = Pick<
	ResolveIedInstanceParams,
	'sourceQuery' | 'iedRef' | 'operation'
> & {
	targetInstance: Scl.Ref<'IED'>
	/** The uuid of the IID's IED, when it carries one. */
	uuid: string | undefined
	/** The name of the IID's IED. */
	iedName: string
	/** The attribute the IED of the project carries the IID's uuid under. */
	matchKey: MatchKey
}

/** A manufacturer and a type, each when given. */
export type DeviceOf = { manufacturer: string | undefined; type: string | undefined }

/** `NOT_A_VERSION_OF_FILE` for an IID that is not one of the IED named, with what names both. */
export type NotTheNamedIedParams = {
	reason: Extract<NotAVersionReason, 'other-ied' | 'other-name' | 'other-device'>
	meta: Record<string, string | undefined>
	operation: ResolveIedInstanceParams['operation']
}

/** The IED of the project the consumer names. */
export type NamedRecordParams = { targetInstance: Scl.Ref<'IED'> }

/** The device of the IED named, and of the IID's IED. */
export type SameDeviceParams = { device: DeviceOf; otherDevice: DeviceOf }
