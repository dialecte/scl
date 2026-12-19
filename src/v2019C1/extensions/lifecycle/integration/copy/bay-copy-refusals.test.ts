import { B1_IN_VL1 } from './bay-copy-helpers.constants'
import { ref, reportCopy } from './copy-helpers'
import bayXml from './fixtures/a-bay-to-copy.xml?raw'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { CopyCase } from './copy-helpers.types'
import type { SclTest } from '@/v2019C1/test'

// a-bay-to-copy.xml: S1/VL1/B1 holds L1, L2, QA1 and F1; B2 holds nothing; S1/VL2 holds nothing.

// The copy of a Bay is offered for a Bay under a VoltageLevel only: the root is a policy of the copy, the parent the
// definition's.
describe('bay copy - what is refused before anything is read', () => {
	type RefusedCase = SclTest.BaseXmlTestCase & { copy: CopyCase; expected: string }

	const testCases: SclTest.TestCases<RefusedCase> = {
		// a VoltageLevel is no copy root of an ssd
		'VL1 under VL2 → refused: a VoltageLevel is no copy root (OPTION_NOT_AVAILABLE, copy-not-offered, ref VoltageLevel)':
			{
				sourceXml: bayXml,
				copy: {
					verb: 'ssd',
					// the contract types the root a Bay: a caller of another type is refused at run time
					ref: ref('VoltageLevel', 'vl1') as never,
					anchor: ref('Substation', 's1'),
				},
				expected: 'OPTION_NOT_AVAILABLE copy-not-offered ref VoltageLevel',
			},
		// a Substation is no copy root either
		'S1 under the project → refused: a Substation is no copy root (OPTION_NOT_AVAILABLE, copy-not-offered, ref Substation)':
			{
				sourceXml: bayXml,
				copy: {
					verb: 'ssd',
					ref: ref('Substation', 's1') as never,
					anchor: ref('SCL', 'project'),
				},
				expected: 'OPTION_NOT_AVAILABLE copy-not-offered ref Substation',
			},
		// a Bay sits under a VoltageLevel only
		'B1 under the Substation S1 → refused: a Bay cannot sit under a Substation (INVALID_PARENT_CHILD)':
			{
				sourceXml: bayXml,
				copy: { ...B1_IN_VL1, anchor: ref('Substation', 's1') },
				expected: 'INVALID_PARENT_CHILD',
			},
		// a Bay does not sit under a Bay
		'B1 under B2 → refused: a Bay cannot sit under a Bay (INVALID_PARENT_CHILD)': {
			sourceXml: bayXml,
			copy: { ...B1_IN_VL1, anchor: ref('Bay', 'b2') },
			expected: 'INVALID_PARENT_CHILD',
		},
	}

	async function act({ testCase, source }: SclTest.ActParams<RefusedCase>): Promise<void> {
		const refused = reportCopy({ document: source, copy: testCase.copy }).then(
			() => 'reported',
			function describeRefusal(error: unknown) {
				const dialecteError = toDialecteError(error)
				const meta = dialecteError?.meta as
					| { reason?: string; option?: string; value?: string }
					| undefined
				return meta?.reason
					? `${dialecteError?.key} ${meta.reason} ${meta.option} ${meta.value}`
					: String(dialecteError?.key)
			},
		)
		await expect(refused).resolves.toBe(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})
