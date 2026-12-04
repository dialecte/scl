import { DEFAULT_MAX_CLIENTS, MAX_CLIENTS_ATTRIBUTE } from '../constants/subscribe.constants'

import { readAttribute } from '@/v2019C1/helpers'

import type { AnyRawRecord } from '@dialecte/core'

// dialecte-allow shared-export-changed: read by the subscribe plan and the commit guard of the fix IEDs alike
/** The number of clients a `RptEnabled` serves: its `max`, 1 when it names none. */
export function maxClientsOf(params: { record: AnyRawRecord }): number {
	const max = readAttribute({
		record: params.record,
		name: MAX_CLIENTS_ATTRIBUTE,
		defaults: 'none',
	})
	return Number(max || DEFAULT_MAX_CLIENTS)
}
