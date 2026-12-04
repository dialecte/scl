import { EXT_REF_CONTROL_BLOCK_PAIR } from './control-blocks.constants'
import { EXT_REF_LOGICAL_NODE_PAIR } from './ext-ref-state.constants'

import { SUBSCRIBER_DEVICE_PART_ATTRIBUTES_BY_TAG } from '@/v2019C1/hooks/before-delete/orphaned-refs.constants'

/** Why a subscribe is refused. */
export const SUBSCRIBE_REFUSAL_REASONS = [
	'eng-right-fix',
	'publisher-eng-right-fix',
	'poll',
	'service-mismatch',
	'no-data',
	'not-the-publisher',
	'data-not-in-data-set',
	'already-bound',
	'rpt-enabled-full',
	'publisher-owner-fix',
	'client-not-addressable',
] as const

/** The service an ExtRef is polled by: it has no control block to subscribe to. */
export const POLL_SERVICE = 'Poll'

/** The service an ExtRef receives the data of each kind of control block by, read from the tuple reference naming it. */
export const SERVICE_BY_CONTROL_BLOCK: ReadonlyMap<string, string> = new Map(
	Object.entries(EXT_REF_CONTROL_BLOCK_PAIR.targetByAttribute.tags).map(([service, tagName]) => [
		tagName,
		service,
	]),
)

/** The tag of the element of a report control block holding its client logical nodes. */
export const CLIENTS_CONTAINER_TAG = 'RptEnabled'

/** The attribute of that element telling how many clients the report control block serves; absent reads this. */
export const MAX_CLIENTS_ATTRIBUTE = 'max'

/** The number of clients a `RptEnabled` without `max` serves. */
export const DEFAULT_MAX_CLIENTS = 1

/** The attribute of a registration naming the access point of the subscriber the control block reaches it by. */
export const REGISTRATION_AP_REF_ATTRIBUTE = 'apRef'

/** The attributes of an `IEDName` naming a part of the IED, cleared to widen it to the IED: its `apRef` stays. */
export const WIDENED_ATTRIBUTES: readonly string[] =
	SUBSCRIBER_DEVICE_PART_ATTRIBUTES_BY_TAG.get('IEDName') ?? []

/** The attribute of an ExtRef naming, by uuid, the logical node holding the data it names. */
export const LOGICAL_NODE_UUID_ATTRIBUTE: string = EXT_REF_LOGICAL_NODE_PAIR.attribute.uuid

/** The attribute through which an ExtRef names the IED, by name: it is the publisher's already and is written as it is. */
export const EXT_REF_IED_ATTRIBUTE: string | undefined = readIedAttribute()

function readIedAttribute(): string | undefined {
	const { ied } = EXT_REF_CONTROL_BLOCK_PAIR.tuple
	return 'attribute' in ied ? ied.attribute : undefined
}

/** The tag of the address a `ConnectedAP` publishes each kind of control block at; a report is published by none. */
export const ADDRESS_TAG_BY_CONTROL_BLOCK: ReadonlyMap<string, 'GSE' | 'SMV'> = new Map([
	['GSEControl', 'GSE'],
	['SampledValueControl', 'SMV'],
])

/** The tags of the control blocks whose registrations are `IEDName`s, not clients. */
export const IED_NAME_PARENTS: ReadonlySet<string> = new Set(ADDRESS_TAG_BY_CONTROL_BLOCK.keys())

/** The attributes through which a data-set entry names the logical node and the data an `ExtRef` reads: copied when it holds none. */
export const FCDA_ADDRESS_ATTRIBUTES: readonly string[] = [
	'ldInst',
	'prefix',
	'lnClass',
	'lnInst',
	'doName',
	'daName',
]

/** The tags of the elements a `ConnectedAP` publishes a control block at. */
export const PUBLISHED_TAGS = ['GSE', 'SMV'] as const
