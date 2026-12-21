import { B1 } from './bay-copy-helpers.constants'
import { ref } from './copy-helpers'

import type { SsdCopyCase } from './copy-helpers.types'

/** B1 copied beside itself, carrying the IEDs of the record ids given (`pa`, `pb`, `sh`, ...). */
export function b1CarryingIeds(iedIds: readonly string[]): SsdCopyCase {
	return {
		verb: 'ssd',
		ref: B1,
		anchor: ref('VoltageLevel', 'vl1'),
		copiedIeds: iedIds.map((id) => ref('IED', id)),
	}
}
