import { DATA_SET_SERVICE_TAG } from '@/v2019C1/extensions/dataflow/constants/data-cleanup.constants'
import { EXT_REF_LATER_BINDING } from '@/v2019C1/extensions/dataflow/constants/ext-ref-state.constants'

import type { Scl } from '@/v2019C1/config'

/** Why a write inside an IED received with the `dataflow` right is not one the importing project may make. */
export const DATAFLOW_WRITE_REASONS = [
	// no dataflow action of the importing project
	'not-a-dataflow-action',
	// past what the IED's Services allow
	'over-capability',
	// a data set changed while one of its clients belongs to another project
	'data-set-client-of-other-project',
	// an input whose source is not an IED of the project
	'source-of-other-project',
	// the owner of a received IED set or removed: ownership moves only by import
	'owner-changed',
] as const

/** The Services element telling how many control blocks of each kind may be configured. */
export const CAPABILITY_BY_CONTROL_BLOCK: ReadonlyMap<string, Scl.ElementsOf> = new Map<
	string,
	Scl.ElementsOf
>([
	['GSEControl', 'GOOSE'],
	['SampledValueControl', 'SMVsc'],
	['ReportControl', 'ConfReportControl'],
	['LogControl', 'ConfLogControl'],
])

/** The Services element telling how many data sets, of how many entries, may be configured and whether they change. */
export const DATA_SET_CAPABILITY_TAG = DATA_SET_SERVICE_TAG

/** The element holding an IED's or an access point's capabilities. */
export const SERVICES_TAG = 'Services' satisfies Scl.ElementsOf

/** The attribute of a capability element giving how many may be configured. */
export const CAPABILITY_MAX_ATTRIBUTE = 'max'

/** The attribute of `ConfDataSet` giving how many entries a data set may hold. */
export const DATA_SET_MAX_ENTRIES_ATTRIBUTE = 'maxAttributes'

/** The attribute of `ConfDataSet` telling whether configured data sets may change (`true` when absent). */
export const DATA_SET_MODIFY_ATTRIBUTE = 'modify'

/** The attribute of a control block naming the data set it sends. */
export const CONTROL_BLOCK_DATA_SET_ATTRIBUTE = 'datSet'

/** The attribute of a control block raised when its data set changes. */
export const CONTROL_BLOCK_REVISION_ATTRIBUTE = 'confRev'

/** The attribute of an IED naming the project it belongs to. */
export const IED_OWNER_ATTRIBUTE = 'owner'

/** What a control block's `datSet` cleanup changes when the data set it sends is removed. */
export const CONTROL_BLOCK_FOLLOWER_ATTRIBUTES: ReadonlySet<string> = new Set([
	CONTROL_BLOCK_DATA_SET_ATTRIBUTE,
	CONTROL_BLOCK_REVISION_ATTRIBUTE,
])

/** The attributes through which an ExtRef names its source: every attribute a later-binding input leaves out. */
export const EXT_REF_SOURCE_ATTRIBUTES: ReadonlySet<string> = new Set(
	EXT_REF_LATER_BINDING.forbidden,
)

/** The attribute of a `ClientLN` naming the client IED; an `IEDName` names it by its value. */
export const CLIENT_IED_ATTRIBUTE = 'iedName'

/** What a registration (`IEDName`, `ClientLN`) moved to another IED changes beside the name: where it points. */
export const REGISTRATION_ADDRESS_ATTRIBUTES: ReadonlySet<string> = new Set([
	CLIENT_IED_ATTRIBUTE,
	'apRef',
	'apUuid',
	'ldInst',
	'ldUuid',
	'prefix',
	'lnClass',
	'lnInst',
	'lnUuid',
])

/** The attribute of an ExtRef naming its source IED. */
export const EXT_REF_SOURCE_IED_ATTRIBUTE = 'iedName'
