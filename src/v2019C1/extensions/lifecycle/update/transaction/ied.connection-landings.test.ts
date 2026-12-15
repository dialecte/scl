import icdThreeAccessPoints from '../../instantiate/transaction/fixtures/icd-p1-three-access-points-on-w1-and-pb1.xml?raw'
import projectHoldingDefaultSubnet from '../../instantiate/transaction/fixtures/project-west-holding-default-subnet.xml?raw'
import { sourceChoices, updateAcceptingEveryGroup } from './connection-landings-test-steps'
import icdVersion2AddingAp4 from './fixtures/icd-p1-version-2-keeping-the-uuids-adding-access-point-ap4.xml?raw'
import icdVersion2GainingAGse from './fixtures/icd-p1-version-2-keeping-the-uuids-ap1-gaining-a-gse-for-gcb1.xml?raw'
import projectWest from './fixtures/project-west-with-p1-placed-as-bay1-p1-and-bay2-p1-an-s-ied-and-a-copy.xml?raw'

import { describe } from 'vitest'

import {
	importSource,
	onlyIed,
	projectRoot,
} from '@/v2019C1/extensions/lifecycle/apply/ied-placement-test-steps'
import { ALL_XMLNS_NAMESPACES, runSclTestCases } from '@/v2019C1/test'

import type { LandingChoices } from './connection-landings-test-steps.types'
import type { SclTest } from '@/v2019C1/test'

/**
 * A project holding BAY1_P1 connected under W1 by its access point AP1, and a subnetwork Default_Subnet holding BAY3_P1,
 * the lineage of BAY1_P1 being the one version 2 of the ICD keeps.
 */
const projectWestWithAW1AndADefaultSubnet = /* xml */ `
	<SCL ${ALL_XMLNS_NAMESPACES}>
		<Header id="West" fileType="SCD" uuid="f0000000-0000-4000-8000-000000000501" version="1" revision="A"/>
		<Communication>
			<SubNetwork name="W1" type="8-MMS" uuid="e0000000-0000-4000-8000-000000000001">
				<ConnectedAP iedName="BAY1_P1" apName="AP1" apUuid="b1000000-0000-4000-8000-000000000002"/>
			</SubNetwork>
			<SubNetwork name="Default_Subnet" type="8-MMS" uuid="e0000000-0000-4000-8000-000000000011">
				<ConnectedAP iedName="BAY3_P1" apName="AP1" apUuid="b4000000-0000-4000-8000-000000000002"/>
			</SubNetwork>
		</Communication>
		<IED dev:db-id="bay1-p1" name="BAY1_P1" manufacturer="ACME" type="P1" configVersion="1" templateUuid="a2000000-0000-4000-8000-000000000001" uuid="b1000000-0000-4000-8000-000000000001">
			<AccessPoint name="AP1" templateUuid="a1000000-0000-4000-8000-000000000002" uuid="b1000000-0000-4000-8000-000000000002">
				<Server>
					<Authentication/>
					<LDevice inst="LD0" templateUuid="a1000000-0000-4000-8000-000000000003" uuid="b1000000-0000-4000-8000-000000000003">
						<LN0 lnClass="LLN0" inst="" lnType="P1_LLN0" templateUuid="a1000000-0000-4000-8000-000000000004" uuid="b1000000-0000-4000-8000-000000000004">
							<GSEControl name="gcb1" appID="gcb1" confRev="1" templateUuid="a1000000-0000-4000-8000-000000000006" uuid="b1000000-0000-4000-8000-000000000006"/>
						</LN0>
					</LDevice>
				</Server>
			</AccessPoint>
		</IED>
		<IED dev:db-id="bay3-p1" name="BAY3_P1" manufacturer="ACME" type="P1" uuid="b4000000-0000-4000-8000-000000000001">
			<AccessPoint name="AP1" uuid="b4000000-0000-4000-8000-000000000002"/>
		</IED>
		<DataTypeTemplates>
			<LNodeType id="P1_LLN0" lnClass="LLN0"><DO name="Beh" type="P1_ENS"/></LNodeType>
			<DOType id="P1_ENS" cdc="ENS"><DA name="stVal" fc="ST" bType="INT32"/></DOType>
		</DataTypeTemplates>
	</SCL>
`

type ConnectionCase = SclTest.BaseXmlTestCase

type LandedCase = SclTest.BaseXmlTestCase & { choices: LandingChoices }

// The connection of BAY1_P1's access point AP1 is the one it holds, whatever the update brings: what version 2 adds in
// it lands in it, and an access point version 2 adds is connected under the subnetwork the project holds by that name.
describe('tx.lifecycle.update.ied - the connections of an IED updated from a new version of its ICD', () => {
	const testCases: SclTest.TestCases<ConnectionCase> = {
		// project West: BAY1_P1's AP1 connected under W1 (10.0.1.1); version 2 gains a GSE for gcb1 in AP1's connection
		'AP1 connected under W1, version 2 gaining a GSE for gcb1, every group accepted → the GSE in that connection, one connection for AP1':
			{
				// version 2 changes nothing but a GSE for gcb1 in AP1's connection
				sourceXml: icdVersion2GainingAGse,
				targetXml: projectWest,
				expectedQueries: [
					'/default:SCL/default:Communication[count(default:SubNetwork)=1][default:SubNetwork[@name="W1"]][count(default:SubNetwork/default:ConnectedAP[@iedName][@apName])=2]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="W1"][count(default:ConnectedAP[@iedName="BAY1_P1"][@apName="AP1"])=1]/default:ConnectedAP[@iedName="BAY1_P1"][@apName="AP1"][@apUuid=//default:IED[@name="BAY1_P1"]/default:AccessPoint[@name="AP1"]/@uuid][default:Address/default:P[@type="IP"][.="10.0.1.1"]]/default:GSE[@ldInst="LD0"][@cbName="gcb1"][@cbUuid="b1000000-0000-4000-8000-000000000006"]',
					'//default:IED[@name="BAY1_P1"]//default:GSEControl[@name="gcb1"][@uuid="b1000000-0000-4000-8000-000000000006"]',
				],
				unexpectedQueries: [
					'//default:ConnectedAP[@iedName="BAY2_P1"]/default:GSE',
					'//default:SubNetwork[@name="W1"]/default:ConnectedAP[@iedName="TEMPLATE"]',
				],
			},
		// project West: W1 holds BAY1_P1's AP1 and BAY2_P1's AP1; version 2 adds an access point AP4 connected on W1
		'AP1 connected under W1, version 2 adding AP4 with a connection, every group accepted → AP4 connected under the project W1, AP1 still connected once':
			{
				sourceXml: icdVersion2AddingAp4,
				targetXml: projectWest,
				expectedQueries: [
					'/default:SCL/default:Communication[count(default:SubNetwork)=1][default:SubNetwork[@name="W1"]][count(default:SubNetwork/default:ConnectedAP[@iedName][@apName])=3]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="W1"][count(default:ConnectedAP[@iedName="BAY1_P1"])=2]/default:ConnectedAP[@iedName="BAY1_P1"][@apName="AP4"][@apUuid=//default:IED[@name="BAY1_P1"]/default:AccessPoint[@name="AP4"]/@uuid]/default:Address/default:P[@type="IP"][.="10.0.0.4"]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="W1"]/default:ConnectedAP[@iedName="BAY1_P1"][@apName="AP1"][@apUuid=//default:IED[@name="BAY1_P1"]/default:AccessPoint[@name="AP1"]/@uuid]/default:Address/default:P[.="10.0.1.1"]',
				],
				unexpectedQueries: [
					'//default:ConnectedAP[@iedName="TEMPLATE"]',
					'//default:SubNetwork[@name="W1"]/default:ConnectedAP[@iedName="BAY1_P1"][@apName="AP1"][2]',
				],
			},
	}

	async function act(params: SclTest.ActParams<ConnectionCase>): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const sourceQuery = await importSource({ project, xml: testCase.sourceXml, fileName: 'P1.icd' })
		await updateAcceptingEveryGroup({ target, sourceQuery, options: {} })
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// A landing or a left-out naming the connection of an access point the IED already connects is ignored: the connection
// stays where it is.
describe('tx.lifecycle.update.ied - a connection landed or left out for an access point the IED already connects', () => {
	const testCases: SclTest.TestCases<LandedCase> = {
		// the project's own W1 holds BAY1_P1's AP1; Default_Subnet holds BAY3_P1; AP1's source connection is landed on Default_Subnet
		'AP1 connected under W1, version 2 gaining a GSE, AP1 landed on Default_Subnet → the connection stays under W1 and gains the GSE, nothing added to Default_Subnet':
			{
				// version 2 changes nothing but a GSE for gcb1 in AP1's connection
				sourceXml: icdVersion2GainingAGse,
				targetXml: projectWestWithAW1AndADefaultSubnet,
				choices: { landedOn: { AP1: 'Default_Subnet' } },
				expectedQueries: [
					'/default:SCL/default:Communication[count(default:SubNetwork)=2][count(default:SubNetwork/default:ConnectedAP[@iedName][@apName])=2]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="W1"][count(default:ConnectedAP)=1]/default:ConnectedAP[@iedName="BAY1_P1"][@apName="AP1"][@apUuid=//default:IED[@name="BAY1_P1"]/default:AccessPoint[@name="AP1"]/@uuid]/default:GSE[@ldInst="LD0"][@cbName="gcb1"][@cbUuid="b1000000-0000-4000-8000-000000000006"]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="Default_Subnet"][count(default:ConnectedAP)=1]/default:ConnectedAP[@iedName="BAY3_P1"]',
				],
				unexpectedQueries: [
					'//default:SubNetwork[@name="Default_Subnet"]/default:ConnectedAP[@iedName="BAY1_P1"]',
				],
			},
		'AP1 connected under W1, version 2 gaining a GSE, AP1 left out → the connection stays under W1 and gains the GSE, nothing added to Default_Subnet':
			{
				// version 2 changes nothing but a GSE for gcb1 in AP1's connection
				sourceXml: icdVersion2GainingAGse,
				targetXml: projectWestWithAW1AndADefaultSubnet,
				choices: { leftOut: ['AP1'] },
				expectedQueries: [
					'/default:SCL/default:Communication[count(default:SubNetwork)=2][count(default:SubNetwork/default:ConnectedAP[@iedName][@apName])=2]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="W1"][count(default:ConnectedAP)=1]/default:ConnectedAP[@iedName="BAY1_P1"][@apName="AP1"][@apUuid=//default:IED[@name="BAY1_P1"]/default:AccessPoint[@name="AP1"]/@uuid]/default:GSE[@ldInst="LD0"][@cbName="gcb1"][@cbUuid="b1000000-0000-4000-8000-000000000006"]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="Default_Subnet"][count(default:ConnectedAP)=1]/default:ConnectedAP[@iedName="BAY3_P1"]',
				],
				unexpectedQueries: [
					'//default:SubNetwork[@name="Default_Subnet"]/default:ConnectedAP[@iedName="BAY1_P1"]',
				],
			},
	}

	async function act(params: SclTest.ActParams<LandedCase>): Promise<SclTest.ActResult> {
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

// An update on a project holding no instance of the IED places it: the landings and the left-out are the placement's.
describe('tx.lifecycle.update.ied - the connections of an IED the update places', () => {
	const testCases: SclTest.TestCases<LandedCase> = {
		// the ICD: AP1 and AP2 on W1, AP3 on PB1; the project holds Default_Subnet only and no instance of the IED
		'the project holding no instance, AP1 landed on Default_Subnet → the IED placed with AP1 connected there, W1 added holding AP2 only':
			{
				sourceXml: icdThreeAccessPoints,
				targetXml: projectHoldingDefaultSubnet,
				choices: { landedOn: { AP1: 'Default_Subnet' } },
				expectedQueries: [
					'/default:SCL/default:Communication[count(default:SubNetwork)=3][count(default:SubNetwork/default:ConnectedAP[@iedName][@apName])=4]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="Default_Subnet"][count(default:ConnectedAP)=2]/default:ConnectedAP[@iedName="TEMPLATE"][@apName="AP1"][@apUuid=//default:IED[@name="TEMPLATE"]/default:AccessPoint[@name="AP1"]/@uuid]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="W1"][count(default:ConnectedAP)=1]/default:ConnectedAP[@iedName="TEMPLATE"][@apName="AP2"]',
				],
				unexpectedQueries: ['//default:SubNetwork[@name="W1"]/default:ConnectedAP[@apName="AP1"]'],
			},
	}

	async function act(params: SclTest.ActParams<LandedCase>): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const sourceQuery = await importSource({ project, xml: testCase.sourceXml, fileName: 'P1.icd' })
		const iedRef = await onlyIed({ sourceQuery })
		const anchor = await projectRoot(target.query)
		const options = await sourceChoices({
			sourceQuery,
			targetQuery: target.query,
			choices: testCase.choices,
		})
		// built through a variable: the options are not yet on the verb's parameters
		const updateParams = { sourceQuery, iedRef, anchor, fileType: 'ICD', ...options } as const
		await target.transaction(async function placeTheIed(tx) {
			await tx.lifecycle.update.ied(updateParams)
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})
