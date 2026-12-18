import { ref } from '../copy/copy-helpers'

import type { CopyCase } from '../copy/copy-helpers.types'

export const F1_TO_B3: CopyCase = {
	verb: 'fsd',
	ref: ref('Function', 'f1'),
	anchor: ref('Bay', 'b3'),
}
export const A7_TO_B3: CopyCase = {
	verb: 'asd',
	ref: ref('Application', 'a7'),
	anchor: ref('Bay', 'b3'),
}

/** The copy of F1's Block input under B3, and the copy of its breaker QA1. */
export const COPIED_BLOCK = '//default:Bay[@name="B3"]//v2019C1:SourceRef[@input="Block"]'
export const COPIED_QA1 = '//default:Bay[@name="B3"]//default:ConductingEquipment[@name="QA1"]'

/** F1 copied from another document into the empty Bay B9 of the target. */
export const F1_TO_B9_OF_THE_TARGET: CopyCase = {
	verb: 'fsd',
	ref: ref('Function', 'f1'),
	anchor: ref('Bay', 't-b9'),
}
