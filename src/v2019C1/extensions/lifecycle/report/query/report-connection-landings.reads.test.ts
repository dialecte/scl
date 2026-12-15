import icdThreeAccessPoints from '../../instantiate/transaction/fixtures/icd-p1-three-access-points-on-w1-and-pb1.xml?raw'
import projectHoldingW1AndDefaultSubnet from '../../instantiate/transaction/fixtures/project-west-holding-w1-and-default-subnet.xml?raw'

import { describe, expect } from 'vitest'

import {
	importSource,
	onlyIed,
	projectRoot,
} from '@/v2019C1/extensions/lifecycle/apply/ied-placement-test-steps'
import { landingOptionsOf } from '@/v2019C1/extensions/lifecycle/update/transaction/__tests__/connection-landing-options-test-steps'
import { runSclTestCases } from '@/v2019C1/test'
import { countQueryReads } from '@/v2019C1/test/count-query-reads'

import type { LandingChoices } from '@/v2019C1/extensions/lifecycle/update/transaction/connection-landings-test-steps.types'
import type { SclTest } from '@/v2019C1/test'

// The placement report reads the source a fixed number of times, the options' assert adding one read of its own.
describe('query.lifecycle.report - the source reads of the placement report of a three-AP ICD', () => {
	type TestCase = SclTest.BaseXmlTestCase & {
		choices: LandingChoices
		expectedReads: number
	}

	const testCases: SclTest.TestCases<TestCase> = {
		'no option → the source read once for the placement, nothing more': {
			sourceXml: icdThreeAccessPoints,
			targetXml: projectHoldingW1AndDefaultSubnet,
			choices: {},
			// the source Communication read once, passed down to the description and the placement
			expectedReads: 12,
		},
		'AP1 landed on the existing Default_Subnet → the reads with no option plus the assert s ConnectedAP read':
			{
				sourceXml: icdThreeAccessPoints,
				targetXml: projectHoldingW1AndDefaultSubnet,
				choices: { landedOn: { AP1: 'Default_Subnet' } },
				// the source Communication read once, then the assert's ConnectedAP read: 12 and 1
				expectedReads: 13,
			},
	}

	async function act({ project, target, testCase }: SclTest.ActParams<TestCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const source = await importSource({ project, xml: testCase.sourceXml, fileName: 'P1.icd' })
		const options = await landingOptionsOf({
			sourceQuery: source,
			targetQuery: target.query,
			choices: testCase.choices,
		})
		const ref = await onlyIed({ sourceQuery: source })
		const anchor = await projectRoot(target.query)
		const counted = countQueryReads(source)
		await target.query.lifecycle.report({
			verb: 'ied',
			sourceQuery: counted.query,
			ref,
			anchor,
			scenario: 'instantiate',
			...options,
		})
		expect(counted.reads.length).toBe(testCase.expectedReads)
	}

	runSclTestCases.withoutExport({ testCases, act })
})
