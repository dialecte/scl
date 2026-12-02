import { CONF_REV_CONTROL_TAG_NAMES } from './bump-data-set-conf-revs.constants'

import type { SclFileType } from '@/v2019C1/extensions/reference/transaction'

/** The files of an IED's own tool: the limits on what that tool may change are told for an update from one. */
export const IED_TOOL_FILE_TYPES: ReadonlySet<SclFileType | undefined> = new Set(['ICD', 'IID'])

/** What sits in the Communication section: its addresses are the system tool's. */
export const COMMUNICATION_TAGS: ReadonlySet<string> = new Set([
	'Communication',
	'SubNetwork',
	'BitRate',
	'ConnectedAP',
	'Address',
	'P',
	'GSE',
	'SMV',
	'PhysConn',
])

/** The elements allocating the clients of a control block: the system tool's data flow. */
export const REGISTRATION_TAGS: ReadonlySet<string> = new Set(['ClientLN', 'IEDName'])

/** The elements of the process section an IED's file refers to: the system tool's specification. */
export const SPECIFICATION_TAGS: ReadonlySet<string> = new Set(['LNode'])

/** The control blocks, the ones that carry a data set's name and the log control. */
export const CONTROL_BLOCK_TAGS: ReadonlySet<string> = new Set([
	...CONF_REV_CONTROL_TAG_NAMES,
	'LogControl',
])

/** The data set and its entries. */
export const DATA_SET_TAGS: ReadonlySet<string> = new Set(['DataSet', 'FCDA'])
