import {
	listedConnections,
	reportOfTheUpdate,
	skipsConnectionGroups,
	sourceChoices,
	updateAcceptingEveryGroup,
	updateDeciding,
} from './connection-landings-test-steps'
import icdVersion2Ap1AlsoOnW2 from './fixtures/icd-p1-version-2-keeping-the-uuids-ap1-also-on-w2.xml?raw'
import icdVersion2GainingAGse from './fixtures/icd-p1-version-2-keeping-the-uuids-ap1-gaining-a-gse-for-gcb1.xml?raw'
import projectNotConnected from './fixtures/project-west-with-bay1-p1-not-connected-w1-holding-bay2-p1-default-subnet-holding-bay3-p1.xml?raw'
import projectWest from './fixtures/project-west-with-p1-placed-as-bay1-p1-and-bay2-p1-an-s-ied-and-a-copy.xml?raw'

import { describe, expect } from 'vitest'

import { importSource } from '@/v2019C1/extensions/lifecycle/apply/ied-placement-test-steps'
import { runSclTestCases } from '@/v2019C1/test'

import type { LandingChoices } from './connection-landings-test-steps.types'
import type { SclTest } from '@/v2019C1/test'

type DecidedCase = SclTest.BaseXmlTestCase & {
	choices: LandingChoices
}

// An access point the IED holds that nothing connects is connected by the new version only when the consumer takes its
// connection: a group of its own, accepted by default, that a left-out or a skip leaves unwritten, and that lands where
// the consumer chose, else where the project holds the subnetwork of that name.
describe('tx.lifecycle.update.ied - the connection of an access point the IED holds unconnected', () => {
	const testCases: SclTest.TestCases<DecidedCase> = {
		// the project's W1 holds BAY2_P1, its Default_Subnet BAY3_P1; BAY1_P1's AP1 is connected nowhere; version 2 ships AP1's connection on W1
		'AP1 connected nowhere, version 2 shipping its connection, AP1 left out → AP1 stays unconnected':
			{
				sourceXml: icdVersion2GainingAGse,
				targetXml: projectNotConnected,
				choices: { leftOut: ['AP1'] },
				expectedQueries: [
					'/default:SCL/default:Communication[count(default:SubNetwork)=2][count(default:SubNetwork/default:ConnectedAP[@iedName][@apName])=2]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="W1"][count(default:ConnectedAP)=1]/default:ConnectedAP[@iedName="BAY2_P1"]',
				],
				unexpectedQueries: ['//default:ConnectedAP[@iedName="BAY1_P1"]'],
			},
		'AP1 connected nowhere, version 2 shipping its connection, its group accepted → AP1 connected under the project W1 with its GSE, no second W1':
			{
				sourceXml: icdVersion2GainingAGse,
				targetXml: projectNotConnected,
				choices: {},
				expectedQueries: [
					'/default:SCL/default:Communication[count(default:SubNetwork)=2][count(default:SubNetwork/default:ConnectedAP[@iedName][@apName])=3]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="W1"][count(default:ConnectedAP)=2][default:ConnectedAP[@iedName="BAY2_P1"]]/default:ConnectedAP[@iedName="BAY1_P1"][@apName="AP1"][@apUuid=//default:IED[@name="BAY1_P1"]/default:AccessPoint[@name="AP1"]/@uuid][default:Address/default:P[.="10.0.0.1"]]/default:GSE[@cbName="gcb1"][@cbUuid=//default:IED[@name="BAY1_P1"]//default:GSEControl[@name="gcb1"]/@uuid]',
				],
				unexpectedQueries: [
					'//default:SubNetwork[@name="Default_Subnet"]/default:ConnectedAP[@iedName="BAY1_P1"]',
				],
			},
		'AP1 connected nowhere, version 2 shipping its connection, AP1 landed on Default_Subnet → AP1 connected under Default_Subnet beside BAY3_P1, nothing added to W1':
			{
				sourceXml: icdVersion2GainingAGse,
				targetXml: projectNotConnected,
				choices: { landedOn: { AP1: 'Default_Subnet' } },
				expectedQueries: [
					'/default:SCL/default:Communication[count(default:SubNetwork)=2][count(default:SubNetwork/default:ConnectedAP[@iedName][@apName])=3]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="Default_Subnet"][count(default:ConnectedAP)=2][default:ConnectedAP[@iedName="BAY3_P1"]]/default:ConnectedAP[@iedName="BAY1_P1"][@apName="AP1"][@apUuid=//default:IED[@name="BAY1_P1"]/default:AccessPoint[@name="AP1"]/@uuid][default:Address/default:P[.="10.0.0.1"]]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="W1"][count(default:ConnectedAP)=1]/default:ConnectedAP[@iedName="BAY2_P1"]',
				],
				unexpectedQueries: [
					'//default:SubNetwork[@name="W1"]/default:ConnectedAP[@iedName="BAY1_P1"]',
				],
			},
	}

	async function act(params: SclTest.ActParams<DecidedCase>): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const sourceQuery = await importSource({ project, xml: testCase.sourceXml, fileName: 'P1.icd' })
		const options = await sourceChoices({
			sourceQuery,
			targetQuery: target.query,
			choices: testCase.choices,
		})
		await updateAcceptingEveryGroup({ target, sourceQuery, options })
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// The group of such a connection is the consumer's to skip: the rest of the update is written and the access point stays unconnected.
describe('tx.lifecycle.update.ied - the connection group of an access point the IED holds unconnected, skipped', () => {
	const testCases: SclTest.TestCases<DecidedCase> = {
		'AP1 connected nowhere, version 2 shipping its connection, its group skipped → AP1 stays unconnected':
			{
				sourceXml: icdVersion2GainingAGse,
				targetXml: projectNotConnected,
				choices: {},
				expectedQueries: [
					'/default:SCL/default:Communication[count(default:SubNetwork)=2][count(default:SubNetwork/default:ConnectedAP[@iedName][@apName])=2]',
				],
				unexpectedQueries: ['//default:ConnectedAP[@iedName="BAY1_P1"]'],
			},
	}

	async function act(params: SclTest.ActParams<DecidedCase>): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const sourceQuery = await importSource({ project, xml: testCase.sourceXml, fileName: 'P1.icd' })
		const options = await sourceChoices({
			sourceQuery,
			targetQuery: target.query,
			choices: testCase.choices,
		})
		await updateDeciding({ target, sourceQuery, options, decide: skipsConnectionGroups })
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

type ListedCase = SclTest.BaseXmlTestCase & {
	choices: LandingChoices
	/** The connections the report lists, by access point and where (see `listedConnections`). */
	expectedListed: string[]
}

// The report offers the connection of such an access point as a group of its own; one the consumer left out is not listed.
describe('tx.lifecycle.report - the connection of an access point the IED holds unconnected', () => {
	const testCases: SclTest.TestCases<ListedCase> = {
		'AP1 connected nowhere, version 2 shipping its connection → listed as a group of its own, added, suggested accept, not a companion of the IED group':
			{
				sourceXml: icdVersion2GainingAGse,
				targetXml: projectNotConnected,
				choices: {},
				expectedListed: ['AP1 in a group of its own (ConnectedAP added, suggested accept)'],
			},
		// project West connects AP1 under W1; version 2 connects it on W1 and on W2
		'AP1 connected under W1, version 2 connecting AP1 on W1 and on W2 → the connection on W2 listed as a group of its own, the one on W1 not listed':
			{
				sourceXml: icdVersion2Ap1AlsoOnW2,
				targetXml: projectWest,
				choices: {},
				expectedListed: ['AP1 in a group of its own (SubNetwork added, suggested accept)'],
			},
		'AP1 connected nowhere, version 2 shipping its connection, AP1 left out → not listed': {
			sourceXml: icdVersion2GainingAGse,
			targetXml: projectNotConnected,
			choices: { leftOut: ['AP1'] },
			expectedListed: [],
		},
	}

	async function act(params: SclTest.ActParams<ListedCase>): Promise<void> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const sourceQuery = await importSource({ project, xml: testCase.sourceXml, fileName: 'P1.icd' })
		const options = await sourceChoices({
			sourceQuery,
			targetQuery: target.query,
			choices: testCase.choices,
		})
		const report = await reportOfTheUpdate({ target, sourceQuery, options })
		const listed = await listedConnections({ report, sourceQuery })
		expect(listed).toEqual(testCase.expectedListed)
	}

	runSclTestCases.withoutExport({ testCases, act })
})
