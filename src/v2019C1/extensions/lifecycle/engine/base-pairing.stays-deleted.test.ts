import { staysDeletedIn } from './base-pairing'

import { describe, expect, it } from 'vitest'

// What the project deleted and the newer version left as the base had it: an entry of a data set the device fixes is
// put back, whatever the kind of file; what the device owns is put back too; the rest stays deleted.
describe('staysDeletedIn - what stays deleted of what the project deleted', () => {
	const basePairing = {
		staysDeleted: new Set(['ln', 'gcb']),
		staysDeletedEntries: new Map([
			['entry-fixed', 'ds-fixed'],
			['entry-free', 'ds-free'],
		]),
	}
	const testCases = [
		{
			name: 'no device part, no fixed data set → everything stays deleted',
			deviceOwned: [],
			fixedDataSets: [],
			expected: ['ln', 'gcb', 'entry-fixed', 'entry-free'],
		},
		{
			name: 'a fixed data set, no device part → its entry is put back, the rest stays',
			deviceOwned: [],
			fixedDataSets: ['ds-fixed'],
			expected: ['ln', 'gcb', 'entry-free'],
		},
		{
			name: 'a device part, no fixed data set → the part is put back, the rest stays',
			deviceOwned: ['gcb'],
			fixedDataSets: [],
			expected: ['ln', 'entry-fixed', 'entry-free'],
		},
		{
			name: 'a device entry of a fixed data set → put back once, the rest stays',
			deviceOwned: ['entry-fixed'],
			fixedDataSets: ['ds-fixed'],
			expected: ['ln', 'gcb', 'entry-free'],
		},
	]

	it.each(testCases)('$name', ({ deviceOwned, fixedDataSets, expected }) => {
		const stays = staysDeletedIn({
			basePairing: { ...basePairing, consumedGroupLess: new Set() },
			deviceOwned: new Set(deviceOwned),
			fixedDataSets: new Set(fixedDataSets),
		})
		expect([...stays].sort()).toEqual([...expected].sort())
	})
})
