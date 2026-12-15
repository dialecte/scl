import {
	gatewayOfAp1,
	appidOfMsvcb1,
	ipOfAp1,
	ipOfAp2,
	macOfGcb1,
	reportAndApply,
	subNetworkKept,
	withoutUuids,
} from './__tests__/iid-connection-update-test-steps'
import iidAddressed10009GainingAGateway from './fixtures/iid-connection-update/iid-p1-addressed-10-0-0-9-gaining-an-ip-gateway.xml?raw'
import iidAddressed10009Gcb1OnAnotherMac from './fixtures/iid-connection-update/iid-p1-addressed-10-0-0-9-gcb1-on-another-mac.xml?raw'
import iidAddressed10009 from './fixtures/iid-connection-update/iid-p1-addressed-10-0-0-9.xml?raw'
import iidAlsoOnW2 from './fixtures/iid-connection-update/iid-p1-also-on-w2.xml?raw'
import iidAp2Addressed10008 from './fixtures/iid-connection-update/iid-p1-ap2-addressed-10-0-0-8.xml?raw'
import iidGainingAGateway from './fixtures/iid-connection-update/iid-p1-gaining-an-ip-gateway.xml?raw'
import iidGcb1OnAnotherMac from './fixtures/iid-connection-update/iid-p1-gcb1-on-another-mac.xml?raw'
import iidMsvcb1OnAnotherAppid from './fixtures/iid-connection-update/iid-p1-msvcb1-on-another-appid.xml?raw'
import iidOnAnotherPort from './fixtures/iid-connection-update/iid-p1-on-another-port.xml?raw'
import iidOnW1OfOtherSettings from './fixtures/iid-connection-update/iid-p1-on-w1-of-other-settings.xml?raw'
import iidOnW2Addressed10009 from './fixtures/iid-connection-update/iid-p1-on-w2-addressed-10-0-0-9.xml?raw'
import iidOnW2GainingAGateway from './fixtures/iid-connection-update/iid-p1-on-w2-gaining-an-ip-gateway.xml?raw'
import iidOnW2 from './fixtures/iid-connection-update/iid-p1-on-w2.xml?raw'
import iidOnW3 from './fixtures/iid-connection-update/iid-p1-on-w3.xml?raw'
import iidWithSub1AtAnotherAddress from './fixtures/iid-connection-update/iid-p1-with-sub1-at-another-address.xml?raw'
import iidWithoutCommunication from './fixtures/iid-connection-update/iid-p1-without-communication.xml?raw'
import iidWithoutIpSubnet from './fixtures/iid-connection-update/iid-p1-without-ip-subnet.xml?raw'
import projectNorth from './fixtures/iid-connection-update/project-north-with-p1-addressed-on-w1.xml?raw'

import { describe } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { DecisionPolicy } from '@/v2019C1/extensions/lifecycle/engine/decision-policy.types'
import type { SclTest } from '@/v2019C1/test'

const W1 = '/default:SCL/default:Communication/default:SubNetwork[@name="W1"]'
const AP1_ON_W1 = `${W1}/default:ConnectedAP[@iedName="P1"][@apName="AP1"]`
const AP2_ON_W1 = `${W1}/default:ConnectedAP[@iedName="P1"][@apName="AP2"]`
const P1_AT_10_0_0_1 = `${AP1_ON_W1}/default:Address/default:P[@type="IP"][.="10.0.0.1"]`
const P1_AT_10_0_0_9 = `${AP1_ON_W1}/default:Address/default:P[@type="IP"][.="10.0.0.9"]`
const GCB1_GSE = `${AP1_ON_W1}/default:GSE[@cbName="GCB1"]`
const SUB1_AT_10_0_0_3 = `${W1}/default:ConnectedAP[@iedName="SUB1"]/default:Address/default:P[@type="IP"][.="10.0.0.3"]`
const NO_W2 = '//default:SubNetwork[@name="W2"]'
const P1_IED = '/default:SCL/default:IED[@name="P1"][@uuid="d6000000-0000-4000-8000-000000000001"]'
const SUB_INPUTS = [
	'//default:IED[@name="SUB1"]//default:ExtRef[@intAddr="In1"][@srcCBName="GCB1"][@srcCBUuid="d6000000-0000-4000-8000-000000000006"]',
	'//default:IED[@name="SUB2"]//default:ExtRef[@intAddr="In1"][@srcCBName="GCB1"]',
]

type ApplyCase = SclTest.BaseXmlTestCase & {
	decisionPolicy?: DecisionPolicy
	/** The groups of the report, as `groupSummaries` gives them. */
	expectedGroups?: Record<string, unknown>[]
	/** The warnings of the report, as `warningSummaries` gives them. */
	expectedWarnings?: Record<string, unknown>[]
}

// What the IID gives otherwise on the connections the project holds and lists no change for stays the project's.
describe('tx.lifecycle.apply - P1 updated from its IID, the connections as the project holds them', () => {
	const testCases: SclTest.TestCases<ApplyCase> = {
		'P1 s IID whose W1 gives another type, description and bit rate, under every-change → no group, and after apply W1 s type, description, bit rate and P1 s one connection as the project holds them':
			{
				sourceXml: iidOnW1OfOtherSettings,
				targetXml: projectNorth,
				decisionPolicy: 'every-change',
				expectedGroups: [],
				expectedQueries: [
					`${W1}[@type="8-MMS"][@desc="Bay LAN"][count(default:ConnectedAP[@iedName="P1"][@apName="AP1"])=1]/default:BitRate[.="100"]`,
					P1_AT_10_0_0_1,
				],
			},
		'P1 s IID also holding SUB1 s connection at another address → no group, and after apply SUB1 s address unchanged':
			{
				sourceXml: iidWithSub1AtAnotherAddress,
				targetXml: projectNorth,
				allowIncoherentReferences: 'the IID of P1 holds the connection of SUB1, an IED it lacks',
				expectedGroups: [],
				expectedQueries: [SUB1_AT_10_0_0_3],
			},
		'P1 s IID without a Communication → no group, and after apply P1 s connections and their addresses unchanged':
			{
				sourceXml: iidWithoutCommunication,
				targetXml: projectNorth,
				expectedGroups: [],
				expectedQueries: [
					P1_AT_10_0_0_1,
					`${GCB1_GSE}/default:Address/default:P[@type="MAC-Address"][.="01-0C-CD-01-00-01"]`,
					`${AP2_ON_W1}/default:Address/default:P[@type="IP"][.="10.0.0.2"]`,
				],
			},
		'P1 s IID without the subnet mask the project gives P1 → no group, and after apply the subnet mask kept':
			{
				sourceXml: iidWithoutIpSubnet,
				targetXml: projectNorth,
				expectedGroups: [],
				expectedQueries: [
					`${AP1_ON_W1}/default:Address/default:P[@type="IP-SUBNET"][.="255.255.255.0"]`,
				],
			},
		'P1 s IID giving its physical connection another port → no group, and after apply the project s port kept':
			{
				sourceXml: iidOnAnotherPort,
				targetXml: projectNorth,
				expectedGroups: [],
				expectedQueries: [`${AP1_ON_W1}/default:PhysConn/default:P[@type="Port"][.="1-A"]`],
				unexpectedQueries: ['//default:P[@type="Port"][.="1-B"]'],
			},
	}

	async function act(params: SclTest.ActParams<ApplyCase>): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		await reportAndApply({ project, target, testCase, decide: 'accept', warnings: false })
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// Each address value the IID changes is a change of its own: accepted, it is written, the rest of P1 as it was.
describe('tx.lifecycle.apply - P1 s IID changing an address value, every group accepted', () => {
	const testCases: SclTest.TestCases<ApplyCase> = {
		'P1 s IID addressing P1 10.0.0.9 on W1, that group accepted → P1 addressed 10.0.0.9 on W1 with one connection, its subnet mask, SUB1 s address and W1 s settings unchanged':
			{
				sourceXml: iidAddressed10009,
				targetXml: projectNorth,
				expectedGroups: [ipOfAp1()],
				expectedQueries: [
					`${W1}[@type="8-MMS"][@desc="Bay LAN"][count(default:ConnectedAP[@iedName="P1"][@apName="AP1"])=1]/default:BitRate[.="100"]`,
					P1_AT_10_0_0_9,
					`${AP1_ON_W1}/default:Address/default:P[@type="IP-SUBNET"][.="255.255.255.0"]`,
					SUB1_AT_10_0_0_3,
				],
				unexpectedQueries: [P1_AT_10_0_0_1],
			},
		'P1 s IID addressing P1 10.0.0.9, read without uuids and imported with its content hash → the same one group suggested skip, and after accept every uuid of P1, of W1 and of P1 s connection the project s':
			{
				// the IID read without any uuid: its import derives them from the file's content
				sourceXml: withoutUuids(iidAddressed10009),
				targetXml: projectNorth,
				expectedGroups: [ipOfAp1()],
				expectedQueries: [
					`${P1_IED}[count(.//*[@uuid])=7]/default:AccessPoint[@name="AP1"][@uuid="d6000000-0000-4000-8000-000000000002"]/default:Server/default:LDevice[@uuid="d6000000-0000-4000-8000-000000000003"]/default:LN0[@uuid="d6000000-0000-4000-8000-000000000004"]/default:DataSet[@uuid="d6000000-0000-4000-8000-000000000005"]`,
					`${P1_IED}//default:GSEControl[@uuid="d6000000-0000-4000-8000-000000000006"]`,
					`${P1_IED}//default:SampledValueControl[@uuid="d6000000-0000-4000-8000-000000000007"]`,
					`${P1_IED}/default:AccessPoint[@name="AP2"][@uuid="d6000000-0000-4000-8000-000000000008"]`,
					`${W1}[@uuid="c6000000-0000-4000-8000-000000000001"]/default:ConnectedAP[@apName="AP1"][@apUuid="d6000000-0000-4000-8000-000000000002"]/default:Address/default:P[@type="IP"][.="10.0.0.9"]`,
				],
			},
		'P1 s IID giving the GSE of GCB1 another MAC address and minimum time, that group accepted → the MAC address written, the minimum time the project s, the inputs and the registration of SUB1 and SUB2 unchanged':
			{
				sourceXml: iidGcb1OnAnotherMac,
				targetXml: projectNorth,
				expectedGroups: [macOfGcb1()],
				expectedQueries: [
					`${GCB1_GSE}[default:MinTime[.="4"]]/default:Address/default:P[@type="MAC-Address"][.="01-0C-CD-01-00-02"]`,
					...SUB_INPUTS,
					'//default:GSEControl[@name="GCB1"]/default:IEDName[.="SUB1"]',
				],
			},
		'P1 s IID giving the SMV of MSVCB1 another APPID, that group accepted → the APPID written, SUB2 s input unchanged':
			{
				sourceXml: iidMsvcb1OnAnotherAppid,
				targetXml: projectNorth,
				expectedGroups: [appidOfMsvcb1()],
				expectedQueries: [
					`${AP1_ON_W1}/default:SMV[@cbName="MSVCB1"]/default:Address/default:P[@type="APPID"][.="4002"]`,
					'//default:IED[@name="SUB2"]//default:ExtRef[@intAddr="In2"][@srcCBName="MSVCB1"][@srcCBUuid="d6000000-0000-4000-8000-000000000007"]',
				],
			},
		'P1 s IID addressing its second access point 10.0.0.8, that group accepted → 10.0.0.8 written on the second access point s connection, the first access point s connection unchanged':
			{
				sourceXml: iidAp2Addressed10008,
				targetXml: projectNorth,
				expectedGroups: [ipOfAp2()],
				expectedQueries: [
					`${AP2_ON_W1}/default:Address/default:P[@type="IP"][.="10.0.0.8"]`,
					P1_AT_10_0_0_1,
				],
			},
	}

	async function act(params: SclTest.ActParams<ApplyCase>): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		await reportAndApply({ project, target, testCase, decide: 'accept', warnings: false })
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// A group skipped writes nothing; the report tells which connections it leaves as they are.
describe('tx.lifecycle.apply - P1 s IID adding to its connections, every group skipped', () => {
	const testCases: SclTest.TestCases<ApplyCase> = {
		'P1 s IID gaining an IP gateway on its connection → one group adding it, suggested accept, owned by the system tool, and skipped nothing written':
			{
				sourceXml: iidGainingAGateway,
				targetXml: projectNorth,
				expectedGroups: [gatewayOfAp1()],
				expectedWarnings: [],
				expectedQueries: [P1_AT_10_0_0_1],
				unexpectedQueries: ['//default:P[@type="IP-GATEWAY"]'],
			},
		'P1 s IID connecting its access point on W1 unchanged and also on a W2 the project lacks → one group adding W2 with that connection, owned by the system tool, no warning on the subnetwork, and skipped no W2 written':
			{
				sourceXml: iidAlsoOnW2,
				targetXml: projectNorth,
				expectedGroups: [
					{
						line: 'added SubNetwork',
						suggested: 'accept',
						owners: ['system-tool'],
						flags: ['communication'],
					},
				],
				expectedWarnings: [],
				expectedQueries: [P1_AT_10_0_0_1],
				unexpectedQueries: [NO_W2],
			},
	}

	async function act(params: SclTest.ActParams<ApplyCase>): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		await reportAndApply({ project, target, testCase, decide: 'skip', warnings: true })
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// With no decision each group takes the action it suggests; a connection the IID puts on another subnetwork is told and left.
describe('tx.lifecycle.apply - P1 s IID applied without decisions', () => {
	const testCases: SclTest.TestCases<ApplyCase> = {
		'that report, which lists that group, applied without decisions → P1 still addressed 10.0.0.1, nothing written':
			{
				sourceXml: iidAddressed10009,
				targetXml: projectNorth,
				expectedGroups: [ipOfAp1()],
				expectedWarnings: [],
				expectedQueries: [P1_AT_10_0_0_1],
				unexpectedQueries: [P1_AT_10_0_0_9],
			},
		'P1 s IID addressing P1 10.0.0.9 and gaining an IP gateway, applied without decisions → the IP group suggested skip and the gateway group suggested accept, only the gateway written':
			{
				sourceXml: iidAddressed10009GainingAGateway,
				targetXml: projectNorth,
				expectedGroups: [gatewayOfAp1(), ipOfAp1()],
				expectedWarnings: [],
				expectedQueries: [
					P1_AT_10_0_0_1,
					`${AP1_ON_W1}/default:Address/default:P[@type="IP-GATEWAY"][.="10.0.0.254"]`,
				],
			},
		'P1 s IID connecting its access point on W2 only, a subnetwork the project lacks, P1 and its address as the project s → no group, one connection-subnetwork-kept warning naming P1 s W1 connection, W1 and the name W2, and after apply no W2':
			{
				sourceXml: iidOnW2,
				targetXml: projectNorth,
				expectedGroups: [],
				expectedWarnings: [subNetworkKept({ sourceSubNetwork: 'W2' })],
				expectedQueries: [P1_AT_10_0_0_1],
				unexpectedQueries: [NO_W2],
			},
		'P1 s IID connecting its access point on W2 only, addressed 10.0.0.9 → the same warning and no group, and after apply P1 still addressed 10.0.0.1 on W1, no W2':
			{
				sourceXml: iidOnW2Addressed10009,
				targetXml: projectNorth,
				expectedGroups: [],
				expectedWarnings: [subNetworkKept({ sourceSubNetwork: 'W2' })],
				expectedQueries: [P1_AT_10_0_0_1],
				unexpectedQueries: [NO_W2, '//default:P[@type="IP"][.="10.0.0.9"]'],
			},
		'P1 s IID connecting its access point on W3, a subnetwork the project holds → no group, one connection-subnetwork-kept warning naming W1 and the name W3, and after apply W3 holding SUB2 s connection alone':
			{
				sourceXml: iidOnW3,
				targetXml: projectNorth,
				expectedGroups: [],
				expectedWarnings: [subNetworkKept({ sourceSubNetwork: 'W3' })],
				expectedQueries: [
					'/default:SCL/default:Communication/default:SubNetwork[@name="W3"][count(default:ConnectedAP)=1]/default:ConnectedAP[@iedName="SUB2"]',
					P1_AT_10_0_0_1,
				],
			},
		'P1 s IID connecting its access point on W2 only and gaining an IP gateway there → one connection-subnetwork-kept warning, no group, and after apply no gateway written and no W2':
			{
				sourceXml: iidOnW2GainingAGateway,
				targetXml: projectNorth,
				expectedGroups: [],
				expectedWarnings: [subNetworkKept({ sourceSubNetwork: 'W2' })],
				expectedQueries: [P1_AT_10_0_0_1],
				unexpectedQueries: [NO_W2, '//default:P[@type="IP-GATEWAY"]'],
			},
	}

	async function act(params: SclTest.ActParams<ApplyCase>): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		await reportAndApply({ project, target, testCase, decide: 'none', warnings: true })
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// Under every-change no group is a default: an apply naming none of them is refused and writes nothing.
describe('tx.lifecycle.apply - P1 s IID changing its connection under every-change, no decision', () => {
	const testCases: SclTest.TestCases<ApplyCase> = {
		'that report under every-change, applied with no decision for the gateway group → refused DECISION_REQUIRED, nothing written':
			{
				sourceXml: iidGainingAGateway,
				targetXml: projectNorth,
				decisionPolicy: 'every-change',
				expectedGroups: [{ ...gatewayOfAp1(), suggested: 'skip', waits: 'no-default' }],
				expectedQueries: [P1_AT_10_0_0_1],
				unexpectedQueries: ['//default:P[@type="IP-GATEWAY"]'],
			},
		'the same report under every-change, applied with no decision for that group → refused DECISION_REQUIRED, nothing written':
			{
				sourceXml: iidAddressed10009,
				targetXml: projectNorth,
				decisionPolicy: 'every-change',
				expectedGroups: [{ ...ipOfAp1(), waits: 'no-default' }],
				expectedQueries: [P1_AT_10_0_0_1],
				unexpectedQueries: [P1_AT_10_0_0_9],
			},
	}

	async function act(params: SclTest.ActParams<ApplyCase>): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		await reportAndApply({
			project,
			target,
			testCase,
			decide: 'none',
			warnings: false,
			refusal: 'DECISION_REQUIRED',
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// Each group is decided on its own: the connection's address accepted, the GSE's skipped.
describe('tx.lifecycle.apply - P1 s IID changing its IP and the MAC address of GCB1, decided apart', () => {
	const testCases: SclTest.TestCases<ApplyCase> = {
		'P1 s IID changing its IP and the MAC address of GCB1, the first group accepted and the second skipped → only the IP written':
			{
				sourceXml: iidAddressed10009Gcb1OnAnotherMac,
				targetXml: projectNorth,
				expectedGroups: [ipOfAp1(), macOfGcb1()],
				expectedQueries: [
					P1_AT_10_0_0_9,
					`${GCB1_GSE}/default:Address/default:P[@type="MAC-Address"][.="01-0C-CD-01-00-01"]`,
				],
				unexpectedQueries: ['//default:P[@type="MAC-Address"][.="01-0C-CD-01-00-02"]'],
			},
	}

	async function act(params: SclTest.ActParams<ApplyCase>): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		await reportAndApply({
			project,
			target,
			testCase,
			decide: 'connection-addresses',
			warnings: false,
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})
