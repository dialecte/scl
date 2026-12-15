import icdThreeAccessPoints from './fixtures/icd-p1-three-access-points-on-w1-and-pb1.xml?raw'
import projectHoldingW1AndDefaultSubnet from './fixtures/project-west-holding-w1-and-default-subnet.xml?raw'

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

// The placement of an IED reads the source a fixed number of times, the options' assert adding one read of its own.
describe('tx.lifecycle.instantiate.ied - the source reads of the placement of a three-AP ICD', () => {
	type TestCase = SclTest.BaseXmlTestCase & {
		choices: LandingChoices
		expectedReads: number
	}

	const testCases: SclTest.TestCases<TestCase> = {
		'no option → the source subnetworks read once, by the placement of the IED': {
			sourceXml: icdThreeAccessPoints,
			targetXml: projectHoldingW1AndDefaultSubnet,
			choices: {},
			// the source subnetworks read once by placeIed, then the carried and the communication reads
			expectedReads: 30,
		},
		'AP1 landed on the existing Default_Subnet → the reads with no option plus the assert s ConnectedAP read':
			{
				sourceXml: icdThreeAccessPoints,
				targetXml: projectHoldingW1AndDefaultSubnet,
				choices: { landedOn: { AP1: 'Default_Subnet' } },
				// the reads with no option, 30, then the assert's ConnectedAP read
				expectedReads: 31,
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
		const iedRef = await onlyIed({ sourceQuery: source })
		const anchor = await projectRoot(target.query)
		const counted = countQueryReads(source)
		await target.transaction(async function placeTheIed(tx) {
			await tx.lifecycle.instantiate.ied({
				sourceQuery: counted.query,
				iedRef,
				anchor,
				fileType: 'ICD',
				...options,
			})
		})
		expect(counted.reads.length).toBe(testCase.expectedReads)
	}

	runSclTestCases.withoutExport({ testCases, act })
})
