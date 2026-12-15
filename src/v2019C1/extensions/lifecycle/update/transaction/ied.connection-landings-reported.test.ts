import {
	listedAdditions,
	reportOfTheUpdate,
	updateAcceptingEveryGroup,
} from './connection-landings-test-steps'
import icdVersion2GainingAGse from './fixtures/icd-p1-version-2-keeping-the-uuids-ap1-gaining-a-gse-for-gcb1.xml?raw'
import projectUnderDefaultSubnet from './fixtures/project-west-with-bay1-p1-connected-under-default-subnet.xml?raw'
import projectWest from './fixtures/project-west-with-p1-placed-as-bay1-p1-and-bay2-p1-an-s-ied-and-a-copy.xml?raw'

import { describe, expect } from 'vitest'

import { importSource } from '@/v2019C1/extensions/lifecycle/apply/ied-placement-test-steps'
import { runSclTestCases } from '@/v2019C1/test'

import type { SclTest } from '@/v2019C1/test'

type ReportedCase = SclTest.BaseXmlTestCase & {
	/** What the report's Communication companion of the IED's group adds (see `listedAdditions`). */
	expectedListed: string[]
	/** The primary tag of each group of the report that adds in a held connection: a change of its own. */
	expectedConnectionGroups: string[]
}

// A connection the project already holds for an access point takes what the new version adds in it; the report lists
// that addition as a change of its own (no longer a companion of the IED's group), and the apply writes it in the
// connection the project holds: what the report shows is what the apply writes.
describe('tx.lifecycle.report - the connection of an access point the IED holds, listed where it is written', () => {
	const testCases: SclTest.TestCases<ReportedCase> = {
		// version 2 connects AP1 on W1 and gains a GSE there; the project connects AP1 under Default_Subnet
		'AP1 connected under Default_Subnet, version 2 gaining a GSE for AP1 on W1 → the GSE listed under the Default_Subnet connection, no W1 listed':
			{
				sourceXml: icdVersion2GainingAGse,
				targetXml: projectUnderDefaultSubnet,
				expectedListed: [],
				expectedConnectionGroups: ['GSE'],
				expectedQueries: [
					'/default:SCL/default:Communication/default:SubNetwork[@name="Default_Subnet"]/default:ConnectedAP[@iedName="BAY1_P1"][@apName="AP1"][default:Address/default:P[.="10.0.1.1"]][count(default:GSE)=1]/default:GSE[@ldInst="LD0"][@cbName="gcb1"][@cbUuid=//default:IED[@name="BAY1_P1"]//default:GSEControl[@name="gcb1"]/@uuid][default:Address/default:P[@type="MAC-Address"][.="01-0C-CD-01-00-01"]][default:Address/default:P[@type="APPID"][.="0001"]]',
					'/default:SCL/default:Communication[count(default:SubNetwork)=1][count(default:SubNetwork/default:ConnectedAP[@iedName][@apName])=2]',
				],
				unexpectedQueries: ['//default:SubNetwork[@name="W1"]'],
			},
		'AP1 connected under W1, version 2 gaining a GSE for AP1 on W1 → the GSE listed under the W1 connection':
			{
				sourceXml: icdVersion2GainingAGse,
				targetXml: projectWest,
				expectedListed: [],
				expectedConnectionGroups: ['GSE'],
				expectedQueries: [
					'/default:SCL/default:Communication/default:SubNetwork[@name="W1"]/default:ConnectedAP[@iedName="BAY1_P1"][@apName="AP1"][default:Address/default:P[.="10.0.1.1"]][count(default:GSE)=1]/default:GSE[@ldInst="LD0"][@cbName="gcb1"][@cbUuid=//default:IED[@name="BAY1_P1"]//default:GSEControl[@name="gcb1"]/@uuid][default:Address/default:P[@type="MAC-Address"][.="01-0C-CD-01-00-01"]][default:Address/default:P[@type="APPID"][.="0001"]]',
					'/default:SCL/default:Communication[count(default:SubNetwork)=1][count(default:SubNetwork/default:ConnectedAP[@iedName][@apName])=2]',
				],
			},
	}

	async function act(params: SclTest.ActParams<ReportedCase>): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const sourceQuery = await importSource({ project, xml: testCase.sourceXml, fileName: 'P1.icd' })
		const report = await reportOfTheUpdate({ target, sourceQuery, options: {} })
		const listed = await listedAdditions({ report, sourceQuery, targetQuery: target.query })
		expect(listed).toEqual(testCase.expectedListed)
		const connectionGroups = report.instances
			.flatMap((instance) => instance.groups)
			.map((group) => group.primary.tagName)
			.filter((tagName) => tagName === 'GSE')
		expect(connectionGroups).toEqual(testCase.expectedConnectionGroups)
		// the apply writes what the report listed, the queries on the document read it
		await updateAcceptingEveryGroup({ target, sourceQuery, options: {} })
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})
