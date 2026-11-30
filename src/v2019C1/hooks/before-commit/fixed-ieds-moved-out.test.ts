import breakerWithANoteInTheFixIed from './fixtures/breaker-subscribed-by-a-full-and-a-fix-ied-holding-a-note.xml?raw'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { SclTest } from '@/v2019C1/test'

// breaker-subscribed-by-a-full-and-a-fix-ied-holding-a-note.xml: IED8 holds the full right, IED9 the fix right and a
// Private note. A record moved out of a fix IED is a write there: the commit refuses it where it was (IED9), and the
// note stays in IED9.
describe('commit - a record moved out of a fix IED refuses the commit', () => {
	const testCases: SclTest.TestCases = {
		"the fix IED9's note moved to the full IED8 → refused on the note, the note still in IED9": {
			sourceXml: breakerWithANoteInTheFixIed,
			expectedQueries: ['//default:IED[@name="IED9"]/default:Private[@type="engineering-note"]'],
			unexpectedQueries: ['//default:IED[@name="IED8"]/default:Private'],
		},
	}

	async function act({
		source,
	}: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<SclTest.ActResult> {
		let refused: { key: string | undefined; meta: unknown } | undefined
		try {
			await source.transaction(async function moveTheNote(tx) {
				await tx.any.move(
					{ tagName: 'Private', id: 'private9' },
					{ parent: { tagName: 'IED', id: 'ied8' } },
				)
			})
		} catch (error) {
			const dialecteError = toDialecteError(error)
			refused = { key: dialecteError?.key, meta: dialecteError?.meta }
		}
		expect(refused).toEqual({
			key: 'IED_FIXED_WRITTEN',
			meta: {
				ied: { tagName: 'IED', id: 'ied9', name: 'IED9' },
				record: { tagName: 'Private', id: 'private9' },
				status: 'updated',
			},
		})
		return { assertOn: 'source' }
	}

	runSclTestCases.withExport({ testCases, act })
})
