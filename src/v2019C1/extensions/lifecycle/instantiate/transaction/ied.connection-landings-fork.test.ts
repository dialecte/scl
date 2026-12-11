import { landingOptions } from './connection-landings-test-steps'
import iidThreeAccessPoints from './fixtures/iid-p1-three-access-points-on-w1-and-pb1.xml?raw'
import projectHoldingDefaultSubnet from './fixtures/project-west-holding-default-subnet.xml?raw'

import { describe } from 'vitest'

import {
	importSource,
	onlyIed,
	projectRoot,
} from '@/v2019C1/extensions/lifecycle/apply/ied-placement-test-steps'
import { runSclTestCases } from '@/v2019C1/test'

import type { SclTest } from '@/v2019C1/test'

// The IED of an IID placed as a fork keeps the file's identity, and its connections land where the consumer says.
describe('tx.lifecycle.instantiate.ied - the connections of an IID placed as a fork', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		// the IID: AP1 and AP2 on W1 (uuid e1…01), AP3 on PB1 (uuid e1…02), the IED and its access points carrying uuids
		'AP1 landed on Default_Subnet and AP3 left out → AP1 connected under Default_Subnet, W1 added holding AP2 only, PB1 absent, the file uuids kept':
			{
				sourceXml: iidThreeAccessPoints,
				targetXml: projectHoldingDefaultSubnet,
				expectedQueries: [
					'/default:SCL/default:Communication[count(default:SubNetwork)=2][count(default:SubNetwork/default:ConnectedAP[@iedName][@apName])=3]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="Default_Subnet"][count(default:ConnectedAP)=2]/default:ConnectedAP[@iedName="P1_1"][@apName="AP1"][@apUuid="a1000000-0000-4000-8000-000000000011"]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="W1"][count(default:ConnectedAP)=1]/default:ConnectedAP[@iedName="P1_1"][@apName="AP2"][@apUuid="a1000000-0000-4000-8000-000000000012"]',
					'/default:SCL/default:IED[@name="P1_1"][@uuid="a1000000-0000-4000-8000-000000000001"]/default:AccessPoint[@name="AP1"][@uuid="a1000000-0000-4000-8000-000000000011"]',
				],
				unexpectedQueries: [
					'//default:SubNetwork[@name="PB1"]',
					'//default:ConnectedAP[@apName="AP3"]',
					'//default:SubNetwork[@name="W1"]/default:ConnectedAP[@apName="AP1"]',
				],
			},
	}

	async function act(
		params: SclTest.ActParams<SclTest.BaseXmlTestCase>,
	): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const sourceQuery = await importSource({ project, xml: testCase.sourceXml, fileName: 'P1.iid' })
		const iedRef = await onlyIed({ sourceQuery })
		const anchor = await projectRoot(target.query)
		const options = await landingOptions({
			sourceQuery,
			targetQuery: target.query,
			landings: { AP1: { existing: { name: 'Default_Subnet' } } },
			leftOut: ['AP3'],
		})
		// built through a variable: the options are not yet on the verb's parameters
		const placeParams = {
			sourceQuery,
			iedRef,
			anchor,
			fileType: 'IID',
			scenario: 'fork',
			...options,
		} as const
		await target.transaction(async function forkTheIed(tx) {
			await tx.lifecycle.instantiate.ied(placeParams)
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})
