import { updateAcceptingEveryGroup } from './connection-landings-test-steps'
import icdVersion2AddingAp4 from './fixtures/icd-p1-version-2-keeping-the-uuids-adding-access-point-ap4.xml?raw'
import icdVersion2Ap1AlsoOnW2 from './fixtures/icd-p1-version-2-keeping-the-uuids-ap1-also-on-w2.xml?raw'
import icdVersion2GainingAGse from './fixtures/icd-p1-version-2-keeping-the-uuids-ap1-gaining-a-gse-for-gcb1.xml?raw'
import projectWestUnderDefaultSubnet from './fixtures/project-west-with-bay1-p1-connected-under-default-subnet.xml?raw'
import projectWest from './fixtures/project-west-with-p1-placed-as-bay1-p1-and-bay2-p1-an-s-ied-and-a-copy.xml?raw'

import { describe } from 'vitest'

import { importSource } from '@/v2019C1/extensions/lifecycle/apply/ied-placement-test-steps'
import { runSclTestCases } from '@/v2019C1/test'

import type { SclTest } from '@/v2019C1/test'

// An access point the IED holds is connected once, where the project connects it: what the new version adds to its
// connection lands in that connection, whatever the subnetwork it sits under, and the new version's other connections
// of it are not merged into it.
describe('tx.lifecycle.update.ied - the connection of an access point the IED holds', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		// the project holds BAY1_P1 and BAY2_P1 under Default_Subnet and no W1; version 2 gains a GSE for gcb1 in AP1's connection under W1
		'AP1 connected under Default_Subnet, version 2 gaining a GSE for gcb1 → the GSE in that connection, no W1, one connection for AP1':
			{
				sourceXml: icdVersion2GainingAGse,
				targetXml: projectWestUnderDefaultSubnet,
				expectedQueries: [
					'/default:SCL/default:Communication[count(default:SubNetwork)=1][count(default:SubNetwork/default:ConnectedAP[@iedName][@apName])=2]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="Default_Subnet"]/default:ConnectedAP[@iedName="BAY1_P1"][@apName="AP1"][@apUuid=//default:IED[@name="BAY1_P1"]/default:AccessPoint[@name="AP1"]/@uuid][count(default:GSE)=1]/default:GSE[@cbName="gcb1"][@cbUuid=//default:IED[@name="BAY1_P1"]//default:GSEControl[@name="gcb1"]/@uuid]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="Default_Subnet"]/default:ConnectedAP[@iedName="BAY1_P1"]/default:Address/default:P[.="10.0.1.1"]',
				],
				unexpectedQueries: [
					'//default:SubNetwork[@name="W1"]',
					'//default:ConnectedAP[@iedName="BAY2_P1"]/default:GSE',
				],
			},
		// version 2 adds AP4 with a connection on W1, beside AP1's
		'AP1 connected under Default_Subnet, version 2 adding AP4 → AP1 keeps its one connection, W1 added holding AP4 only':
			{
				sourceXml: icdVersion2AddingAp4,
				targetXml: projectWestUnderDefaultSubnet,
				expectedQueries: [
					'/default:SCL/default:Communication[count(default:SubNetwork)=2][count(default:SubNetwork/default:ConnectedAP[@iedName][@apName])=3]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="Default_Subnet"]/default:ConnectedAP[@iedName="BAY1_P1"][@apName="AP1"]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="W1"][count(default:ConnectedAP)=1]/default:ConnectedAP[@iedName="BAY1_P1"][@apName="AP4"][@apUuid=//default:IED[@name="BAY1_P1"]/default:AccessPoint[@name="AP4"]/@uuid][default:Address/default:P[.="10.0.0.4"]]',
				],
				unexpectedQueries: ['//default:SubNetwork[@name="W1"]/default:ConnectedAP[@apName="AP1"]'],
			},
		// version 2: AP1 on W1 and on W2, the connection on W2 holding a GSE
		'AP1 connected under W1, version 2 connecting AP1 on W1 and on W2 → the connection under W1 gains nothing from the one on W2':
			{
				sourceXml: icdVersion2Ap1AlsoOnW2,
				targetXml: projectWest,
				expectedQueries: [
					'/default:SCL/default:Communication/default:SubNetwork[@name="W1"]/default:ConnectedAP[@iedName="BAY1_P1"][@apName="AP1"][not(default:GSE)]/default:Address/default:P[.="10.0.1.1"]',
				],
				unexpectedQueries: [
					'//default:SubNetwork[@name="W1"]/default:ConnectedAP[@iedName="BAY1_P1"][2]',
					'//default:SubNetwork[@name="W1"]/default:ConnectedAP[@iedName="BAY1_P1"]/default:GSE',
				],
			},
	}

	async function act(
		params: SclTest.ActParams<SclTest.BaseXmlTestCase>,
	): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const sourceQuery = await importSource({ project, xml: testCase.sourceXml, fileName: 'P1.icd' })
		await updateAcceptingEveryGroup({ target, sourceQuery, options: {} })
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})
