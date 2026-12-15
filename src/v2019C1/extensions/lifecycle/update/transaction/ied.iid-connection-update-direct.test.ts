import { updateP1Directly } from './__tests__/iid-direct-update-test-steps'
import { updateP1DirectlySkippingAValue } from './__tests__/iid-direct-update-with-decisions-test-steps'
import iidAddressed10009 from './fixtures/iid-connection-update/iid-p1-addressed-10-0-0-9.xml?raw'
import projectNorth from './fixtures/iid-connection-update/project-north-with-p1-addressed-on-w1.xml?raw'

import { describe } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { SclTest } from '@/v2019C1/test'

const W1 = '/default:SCL/default:Communication/default:SubNetwork[@name="W1"]'
const AP1_ON_W1 = `${W1}/default:ConnectedAP[@iedName="P1"][@apName="AP1"]`
const P1_AT_10_0_0_1 = `${AP1_ON_W1}/default:Address/default:P[@type="IP"][.="10.0.0.1"]`
const P1_AT_10_0_0_9 = `${AP1_ON_W1}/default:Address/default:P[@type="IP"][.="10.0.0.9"]`
const SUB1_AT_10_0_0_3 = `${W1}/default:ConnectedAP[@iedName="SUB1"]/default:Address/default:P[@type="IP"][.="10.0.0.3"]`

type DirectCase = SclTest.BaseXmlTestCase & { withReport: boolean }

// Asked directly, with no decisions, the update writes no address value the IID gives otherwise: the project's stays.
describe('tx.lifecycle.update.ied - P1 s IID updating P1 directly, without decisions', () => {
	const testCases: SclTest.TestCases<DirectCase> = {
		'a direct update.ied of P1 s IID addressing P1 10.0.0.9, given no report → P1 still addressed 10.0.0.1, nothing else of the connection changed':
			{
				sourceXml: iidAddressed10009,
				targetXml: projectNorth,
				withReport: false,
				expectedQueries: [
					`${AP1_ON_W1}[count(default:Address/default:P)=2][count(default:GSE)=1][count(default:SMV)=1]`,
					P1_AT_10_0_0_1,
					SUB1_AT_10_0_0_3,
				],
				unexpectedQueries: [P1_AT_10_0_0_9],
			},
		'a direct update.ied of that IID given its report and no decisions → P1 still addressed 10.0.0.1':
			{
				sourceXml: iidAddressed10009,
				targetXml: projectNorth,
				withReport: true,
				expectedQueries: [P1_AT_10_0_0_1],
				unexpectedQueries: [P1_AT_10_0_0_9],
			},
	}

	async function act(params: SclTest.ActParams<DirectCase>): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		await updateP1Directly({
			project,
			target,
			sourceXml: testCase.sourceXml,
			withReport: testCase.withReport,
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// Asked directly with decisions and no report, a decision skipping an address value keeps the project's.
describe('tx.lifecycle.update.ied - P1 s IID updating P1 directly, given decisions and no report', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		'a direct update.ied of that IID given no report and a decision skipping the address group → P1 still addressed 10.0.0.1':
			{
				sourceXml: iidAddressed10009,
				targetXml: projectNorth,
				expectedQueries: [P1_AT_10_0_0_1],
				unexpectedQueries: [P1_AT_10_0_0_9],
			},
	}

	async function act(
		params: SclTest.ActParams<SclTest.BaseXmlTestCase>,
	): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		await updateP1DirectlySkippingAValue({
			project,
			target,
			sourceXml: testCase.sourceXml,
			skippedValue: '10.0.0.9',
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})
