import updateDoc from '../../../../../../doc/v2019C1/extensions/update.md?raw'

import { describe, expect, it } from 'vitest'

// The update doc tells how a value is compared when the IED update is given its base: the sentences the consumer reads.
describe('doc/v2019C1/extensions/update.md - the comparison by what a value means', () => {
	it.each([
		['a group-less default stands for every group'],
		["equal as written or in the project's names"],
		['left to its default'],
	])('the doc holds the sentence "%s"', (sentence) => {
		expect(updateDoc).toContain(sentence)
	})
})
