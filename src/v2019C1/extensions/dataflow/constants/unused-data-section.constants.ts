import { CLEANUP_SERVICE_TAGS } from './data-cleanup.constants'

import type { Config } from '@/v2019C1/config'
import type { CleanupServiceTag } from '@/v2019C1/extensions/dataflow/query/data-cleanup-capability.types'
import type { TreeSelect } from '@dialecte/core'

const SERVICES_SELECT = Object.fromEntries(
	CLEANUP_SERVICE_TAGS.map((tagName) => [tagName, true]),
) as Record<CleanupServiceTag, true> satisfies TreeSelect<Config, 'Services'>

export const UNUSED_DATA_SECTION_SELECT = {
	IED: {
		Services: SERVICES_SELECT,
		AccessPoint: {
			Services: SERVICES_SELECT,
			Server: {
				LDevice: {
					LN0: { DataSet: { FCDA: true }, LogControl: true },
					LN: { DataSet: { FCDA: true }, LogControl: true },
				},
			},
		},
	},
} satisfies TreeSelect<Config, 'SCL'>
