import icdVersion2KeepingTheData from './fixtures/icd-p1-version-2-keeping-the-acme-private-data.xml?raw'
import projectWithAccessPoint from './fixtures/project-west-with-bay1-p1-holding-an-acme-access-point-in-a-private.xml?raw'
import projectWithAuthentication from './fixtures/project-west-with-bay1-p1-holding-an-acme-authentication-in-a-private.xml?raw'
import { everyGroup, treeNodesOf, updateOf } from './ied-vendor-private-test-steps'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { SclTest } from '@/v2019C1/test'

type AddedCase = SclTest.BaseXmlTestCase & {
	/** The tag the template's element shares with the vendor's. */
	sharedTag: string
	/** The nodes of the tag shared with the vendor's element the report lists, `<tag> <change>`, sorted. */
	expectedAdded: string[]
}

describe('tx.lifecycle.apply - an element of the template sharing its tag with a vendor element a Private of the project holds', () => {
	const testCases: SclTest.TestCases<AddedCase> = {
		'the template s Authentication, the project s Server holding an Authentication of the vendor in a Private only → added beside it, the vendor s element untouched':
			{
				// the Server of the project holds no Authentication; its ACME-AUTH wrapper holds acme:Authentication
				sourceXml: icdVersion2KeepingTheData,
				targetXml: projectWithAuthentication,
				sharedTag: 'Authentication',
				expectedAdded: ['Authentication added'],
				expectedQueries: [
					'//default:Server/default:Authentication',
					'//default:Server/default:Private[@type="ACME-AUTH"]/*[local-name()="Authentication"][@mode="x"]',
				],
			},
		'the template s AccessPoint AP1, the project s IED holding AP2 and an AccessPoint AP1 of the vendor in a Private → AP1 added, AP2 removed, the vendor s element untouched':
			{
				// the project's access point is AP2; its ACME-AP wrapper holds acme:AccessPoint named AP1
				sourceXml: icdVersion2KeepingTheData,
				targetXml: projectWithAccessPoint,
				sharedTag: 'AccessPoint',
				expectedAdded: ['AccessPoint added', 'AccessPoint removed'],
				expectedQueries: [
					'//default:IED[@name="BAY1_P1"]/default:AccessPoint[@name="AP1"]',
					'//default:IED[@name="BAY1_P1"]/default:Private[@type="ACME-AP"]/*[local-name()="AccessPoint"][@name="AP1"]',
				],
				unexpectedQueries: ['//default:IED[@name="BAY1_P1"]/default:AccessPoint[@name="AP2"]'],
			},
	}

	async function act(params: SclTest.ActParams<AddedCase>): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const lifecycle = await updateOf({ project, target, sourceXml: testCase.sourceXml })
		const report = await target.query.lifecycle.report(lifecycle)
		const authentications = treeNodesOf({ report })
			.filter((node) => node.tagName === testCase.sharedTag)
			.map((node) => `${node.tagName} ${node.change}`)
		expect(authentications.sort()).toEqual(testCase.expectedAdded)
		await target.transaction(async function applyTheUpdate(tx) {
			await tx.lifecycle.apply({
				...lifecycle,
				report,
				resolution: { decisions: everyGroup({ report, decision: 'accept' }) },
			})
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})
