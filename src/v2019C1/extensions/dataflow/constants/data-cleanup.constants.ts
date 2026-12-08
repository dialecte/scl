import { TUPLE_REFERENCE_PAIRS } from '@/v2019C1/constants/reference-pairs'
import { TUPLE_ROLES } from '@/v2019C1/extensions/reference/query/ied-tuple/ied-tuple.constants'
import {
	DATA_SET_CLIENT_OF_OTHER_PROJECT_REASON,
	DATAFLOW_IED_REASON,
	FIXED_IED_REASON,
} from '@/v2019C1/hooks/shared/fixed-ied-writes.constants'

import type { Scl } from '@/v2019C1/config'
import type { TupleReferencePair, TupleRole } from '@/v2019C1/constants/reference-pairs.types'
import type { ConfRevControlTag } from '@/v2019C1/extensions/lifecycle/layers/ied/bump-data-set-conf-revs.types'

/** The Services element telling which values of each control block may change. */
export const SETTINGS_TAG_BY_CONTROL_BLOCK = {
	GSEControl: 'GSESettings',
	SampledValueControl: 'SMVSettings',
	ReportControl: 'ReportSettings',
} as const satisfies Record<ConfRevControlTag, Scl.ElementsOf>

/** The Services element telling whether existing data sets may change. */
export const DATA_SET_SERVICE_TAG = 'ConfDataSet'

/** Every Services element the unused-data cleanup reads. */
export const CLEANUP_SERVICE_TAGS = [
	DATA_SET_SERVICE_TAG,
	...Object.values(SETTINGS_TAG_BY_CONTROL_BLOCK),
	'ConfReportControl',
	'SMVsc',
] as const

/** {@link CLEANUP_SERVICE_TAGS} as a set, for a lookup by any tag name. */
export const CLEANUP_SERVICE_TAG_SET: ReadonlySet<string> = new Set(CLEANUP_SERVICE_TAGS)

/** The setting value that forbids any change. */
export const FIXED_SETTING = 'Fix'

/** Why an element the unused-data cleanup would remove is kept. */
export const KEPT_CLEANUP_REASONS = [
	'fixed',
	'not-modifiable',
	FIXED_IED_REASON,
	DATAFLOW_IED_REASON,
	DATA_SET_CLIENT_OF_OTHER_PROJECT_REASON,
	'used',
] as const

/** The tuple reference through which a data-set entry names the logical node of its data. */
export const FCDA_LOGICAL_NODE_PAIR: TupleReferencePair = TUPLE_REFERENCE_PAIRS.FCDA[0]

/** The parts of a logical node's address a data-set entry names. */
export const LOGICAL_NODE_ADDRESS_ROLES: readonly TupleRole[] = TUPLE_ROLES.filter(
	(role) => FCDA_LOGICAL_NODE_PAIR.tuple[role] !== undefined,
)
