import { ref } from '../copy/copy-helpers'

import type { ApplyMoveParams } from '@/v2019C1/extensions/lifecycle/move/move.types'

export const F1_TO_B1: ApplyMoveParams = { ref: ref('Function', 'f1'), parent: ref('Bay', 'b1') }
export const F1_TO_B2: ApplyMoveParams = { ref: ref('Function', 'f1'), parent: ref('Bay', 'b2') }
export const F1_TO_B3: ApplyMoveParams = { ref: ref('Function', 'f1'), parent: ref('Bay', 'b3') }
export const B1_TO_VL2: ApplyMoveParams = {
	ref: ref('Bay', 'b1'),
	parent: ref('VoltageLevel', 'vl2'),
}
export const A6_TO_VL2: ApplyMoveParams = {
	ref: ref('Application', 'a6'),
	parent: ref('VoltageLevel', 'vl2'),
}
