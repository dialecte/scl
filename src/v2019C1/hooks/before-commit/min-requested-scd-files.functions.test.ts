import { unstampedOf } from './__tests__/min-requested-scd-files.helpers'
import functionBesideIed from './fixtures/a-function-input-beside-an-ied-listing-no-scd.xml?raw'

import { describe } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

// The writes a commit makes on the function side (the name of a behaviour variable following its sibling inputs) are no
// content of an IED: the IED of the project is not stamped, however the transaction ends.
describe('tx - a second input added to a function logical node stamps no IED', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		'a second Trip input added: the first is named Trip(1), P1 stays unstamped': {
			sourceXml: functionBesideIed,
			expectedQueries: [
				'//v2019C1:InputVar[@inputUuid="uuid-first"][@inputName="Trip(1)"]',
				unstampedOf('P1'),
			],
		},
	}

	async function act({
		source,
	}: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<SclTest.ActResult> {
		await source.transaction(async function addSecondInput(tx) {
			await tx.any.addChild({ tagName: 'LNodeInputs', id: 'inputs' } as Scl.Ref<Scl.ElementsOf>, {
				tagName: 'SourceRef',
				attributes: { input: 'Trip', inputInst: '2' },
			})
		})
		return { assertOn: 'source' }
	}

	runSclTestCases.withExport({ testCases, act })
})
