import { communicationListed, projectSubNetworks } from './connection-landings-test-steps'
import icdThreeAccessPoints from './fixtures/icd-p1-three-access-points-on-w1-and-pb1.xml?raw'
import icdThreeWithSubNetworkUuids from './fixtures/icd-p1-three-access-points-with-subnetwork-uuids.xml?raw'
import projectHoldingBusXFromW1 from './fixtures/project-west-holding-bus-x-from-the-icd-w1.xml?raw'
import projectHoldingDefaultSubnet from './fixtures/project-west-holding-default-subnet.xml?raw'
import projectHoldingW1AndDefaultSubnet from './fixtures/project-west-holding-w1-and-default-subnet.xml?raw'
import projectWithoutCommunication from './fixtures/project-west-without-communication.xml?raw'

import { describe, expect } from 'vitest'

import {
	importSource,
	onlyIed,
	projectRoot,
} from '@/v2019C1/extensions/lifecycle/apply/ied-placement-test-steps'
import { readAttribute } from '@/v2019C1/helpers'
import { runSclTestCases } from '@/v2019C1/test'

import type { LandingChoice } from './connection-landings-test-steps.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'
import type * as Core from '@dialecte/core'

type PlacementCase = SclTest.BaseXmlTestCase

type ReportCase = SclTest.BaseXmlTestCase & {
	/** What the report lists of the project's Communication: each companion, then each subnetwork with its change. */
	expectedCommunication: string[]
}

type LandingCase = SclTest.BaseXmlTestCase & {
	/** The landings, by the name of the access point whose source connection each one lands. */
	landings: Record<string, LandingChoice>
	/** The access points whose source connection is not placed. */
	leftOut: string[]
}

// The connections of a placed IED land as the file has them, and on the subnetwork the project holds by the same name
// (its own settings kept): the default every landing is told against.
describe('tx.lifecycle.instantiate.ied - the connections of a placed IED', () => {
	const testCases: SclTest.TestCases<PlacementCase> = {
		// the ICD: AP1 and AP2 on W1 (8-MMS, desc, bit rate 10), AP3 on PB1 (IP); the project: W1 (own desc, bit rate 100) with X, Default_Subnet with Y
		'no landings, the project holding W1 → AP1 and AP2 under the project W1 with its own settings, PB1 added whole':
			{
				sourceXml: icdThreeAccessPoints,
				targetXml: projectHoldingW1AndDefaultSubnet,
				expectedQueries: [
					'/default:SCL/default:Communication[count(default:SubNetwork)=3][default:SubNetwork[@name="W1"]][default:SubNetwork[@name="PB1"]][default:SubNetwork[@name="Default_Subnet"]][count(default:SubNetwork/default:ConnectedAP[@iedName][@apName])=5]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="W1"][@type="8-MMS"][@desc="project station bus"][count(default:ConnectedAP)=3][count(default:BitRate)=1]/default:BitRate[.="100"]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="W1"]/default:ConnectedAP[@iedName="TEMPLATE"][@apName="AP1"][@apUuid=//default:IED[@name="TEMPLATE"]/default:AccessPoint[@name="AP1"]/@uuid]/default:Address/default:P[.="10.0.0.1"]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="W1"]/default:ConnectedAP[@iedName="TEMPLATE"][@apName="AP2"][@apUuid=//default:IED[@name="TEMPLATE"]/default:AccessPoint[@name="AP2"]/@uuid]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="W1"]/default:ConnectedAP[@iedName="X"][@apName="S1"]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="PB1"][@type="IP"][count(default:ConnectedAP)=1]/default:ConnectedAP[@iedName="TEMPLATE"][@apName="AP3"][@apUuid=//default:IED[@name="TEMPLATE"]/default:AccessPoint[@name="AP3"]/@uuid]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="Default_Subnet"][count(default:ConnectedAP)=1]/default:ConnectedAP[@iedName="Y"]',
				],
				unexpectedQueries: [
					'//default:SubNetwork[@name="W1"]/default:ConnectedAP[@apName="AP3"]',
					'//default:SubNetwork[@name="Default_Subnet"]/default:ConnectedAP[@iedName="TEMPLATE"]',
				],
			},
		// the same ICD; the project holds only Default_Subnet (with Y)
		'no landings, the project holding only Default_Subnet → W1 and PB1 added whole, with the file settings':
			{
				sourceXml: icdThreeAccessPoints,
				targetXml: projectHoldingDefaultSubnet,
				expectedQueries: [
					'/default:SCL/default:Communication[count(default:SubNetwork)=3][default:SubNetwork[@name="W1"]][default:SubNetwork[@name="PB1"]][default:SubNetwork[@name="Default_Subnet"]][count(default:SubNetwork/default:ConnectedAP[@iedName][@apName])=4]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="W1"][@type="8-MMS"][@desc="vendor station bus"][count(default:ConnectedAP)=2][count(default:BitRate)=1]/default:BitRate[.="10"]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="W1"]/default:ConnectedAP[@iedName="TEMPLATE"][@apName="AP1"][@apUuid=//default:IED[@name="TEMPLATE"]/default:AccessPoint[@name="AP1"]/@uuid]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="W1"]/default:ConnectedAP[@iedName="TEMPLATE"][@apName="AP2"][@apUuid=//default:IED[@name="TEMPLATE"]/default:AccessPoint[@name="AP2"]/@uuid]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="PB1"][@type="IP"][count(default:ConnectedAP)=1]/default:ConnectedAP[@iedName="TEMPLATE"][@apName="AP3"][@apUuid=//default:IED[@name="TEMPLATE"]/default:AccessPoint[@name="AP3"]/@uuid]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="Default_Subnet"][count(default:ConnectedAP)=1]/default:ConnectedAP[@iedName="Y"]',
				],
				unexpectedQueries: [
					'//default:SubNetwork[@name="Default_Subnet"]/default:ConnectedAP[@iedName="TEMPLATE"]',
				],
			},
	}

	async function act(params: SclTest.ActParams<PlacementCase>): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const sourceQuery = await importSource({ project, xml: testCase.sourceXml, fileName: 'P1.icd' })
		const iedRef = await onlyIed({ sourceQuery })
		const anchor = await projectRoot(target.query)
		await target.transaction(async function placeTheIed(tx) {
			await tx.lifecycle.instantiate.ied({ sourceQuery, iedRef, anchor, fileType: 'ICD' })
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// The report of a placement lists the project's Communication once, in the IED's group.
describe('tx.lifecycle.report - the connections a placement of an IED lists', () => {
	const testCases: SclTest.TestCases<ReportCase> = {
		// the ICD: AP1 and AP2 on W1 (8-MMS, desc, bit rate 10), AP3 on PB1 (IP); the project: W1 (own desc, bit rate 100) with X, Default_Subnet with Y
		'no landings, the project holding W1 → the report listing the three connections and PB1': {
			sourceXml: icdThreeAccessPoints,
			targetXml: projectHoldingW1AndDefaultSubnet,
			expectedCommunication: [
				'Communication',
				'W1 unchanged: 2 connections added',
				'PB1 added: 1 connections added',
			],
		},
	}

	async function act(params: SclTest.ActParams<ReportCase>): Promise<void> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const sourceQuery = await importSource({ project, xml: testCase.sourceXml, fileName: 'P1.icd' })
		const ref = await onlyIed({ sourceQuery })
		const anchor = await projectRoot(target.query)
		const report = await target.query.lifecycle.report({ verb: 'ied', sourceQuery, ref, anchor })
		const listed = await communicationListed({ report, sourceQuery, targetQuery: target.query })
		expect(listed).toEqual(testCase.expectedCommunication)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// A connection the consumer lands is placed where it is told, the others on the default.
describe('tx.lifecycle.instantiate.ied - the connections of a placed IED, landed', () => {
	const testCases: SclTest.TestCases<LandingCase> = {
		// the project holds no W1: AP1 is told to create W1, AP2 stays on the default, which also adds W1
		'AP1 created on W1, AP2 on the default, the project holding no W1 → one W1 with the file settings holding AP1 and AP2':
			{
				sourceXml: icdThreeAccessPoints,
				targetXml: projectHoldingDefaultSubnet,
				landings: { AP1: { create: { name: 'W1' } } },
				leftOut: [],
				expectedQueries: [
					'/default:SCL/default:Communication[count(default:SubNetwork)=3][count(default:SubNetwork[@name="W1"])=1][count(default:SubNetwork/default:ConnectedAP[@iedName][@apName])=4]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="W1"][@type="8-MMS"][@desc="vendor station bus"][count(default:ConnectedAP)=2][count(default:BitRate)=1]/default:BitRate[.="10"]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="W1"]/default:ConnectedAP[@iedName="TEMPLATE"][@apName="AP1"][@apUuid=//default:IED[@name="TEMPLATE"]/default:AccessPoint[@name="AP1"]/@uuid]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="W1"]/default:ConnectedAP[@iedName="TEMPLATE"][@apName="AP2"][@apUuid=//default:IED[@name="TEMPLATE"]/default:AccessPoint[@name="AP2"]/@uuid]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="PB1"][count(default:ConnectedAP)=1]/default:ConnectedAP[@iedName="TEMPLATE"][@apName="AP3"][@apUuid=//default:IED[@name="TEMPLATE"]/default:AccessPoint[@name="AP3"]/@uuid]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="Default_Subnet"][count(default:ConnectedAP)=1]/default:ConnectedAP[@iedName="Y"]',
				],
			},
		// the project holds Default_Subnet only; AP1 is landed on it
		'AP1 landed on Default_Subnet → AP1 connected there naming the placed IED and its access point, W1 added holding AP2 only':
			{
				sourceXml: icdThreeAccessPoints,
				targetXml: projectHoldingDefaultSubnet,
				landings: { AP1: { existing: { name: 'Default_Subnet' } } },
				leftOut: [],
				expectedQueries: [
					'/default:SCL/default:Communication[count(default:SubNetwork)=3][default:SubNetwork[@name="W1"]][default:SubNetwork[@name="PB1"]][default:SubNetwork[@name="Default_Subnet"]][count(default:SubNetwork/default:ConnectedAP[@iedName][@apName])=4]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="Default_Subnet"][count(default:ConnectedAP)=2]/default:ConnectedAP[@iedName="Y"]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="Default_Subnet"]/default:ConnectedAP[@iedName="TEMPLATE"][@apName="AP1"][@apUuid=//default:IED[@name="TEMPLATE"]/default:AccessPoint[@name="AP1"]/@uuid]/default:Address/default:P[.="10.0.0.1"]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="W1"][@type="8-MMS"][count(default:ConnectedAP)=1]/default:ConnectedAP[@apName="AP2"]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="PB1"][count(default:ConnectedAP)=1]/default:ConnectedAP[@apName="AP3"]',
				],
				unexpectedQueries: ['//default:SubNetwork[@name="W1"]/default:ConnectedAP[@apName="AP1"]'],
			},
		// the project holds Default_Subnet only; AP1 creates W1 (the file's own), AP2 is landed on Default_Subnet
		'AP1 created on W1, AP2 landed on Default_Subnet → W1 added with the file settings holding AP1 only, AP2 under Default_Subnet':
			{
				sourceXml: icdThreeAccessPoints,
				targetXml: projectHoldingDefaultSubnet,
				landings: {
					AP1: { create: { name: 'W1' } },
					AP2: { existing: { name: 'Default_Subnet' } },
				},
				leftOut: [],
				expectedQueries: [
					'/default:SCL/default:Communication[count(default:SubNetwork)=3][count(default:SubNetwork[@name="W1"])=1][count(default:SubNetwork/default:ConnectedAP[@iedName][@apName])=4]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="W1"][@type="8-MMS"][@desc="vendor station bus"][count(default:ConnectedAP)=1][count(default:BitRate)=1]/default:BitRate[.="10"]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="W1"]/default:ConnectedAP[@iedName="TEMPLATE"][@apName="AP1"][@apUuid=//default:IED[@name="TEMPLATE"]/default:AccessPoint[@name="AP1"]/@uuid]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="Default_Subnet"][count(default:ConnectedAP)=2]/default:ConnectedAP[@iedName="Y"]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="Default_Subnet"]/default:ConnectedAP[@iedName="TEMPLATE"][@apName="AP2"][@apUuid=//default:IED[@name="TEMPLATE"]/default:AccessPoint[@name="AP2"]/@uuid]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="PB1"][count(default:ConnectedAP)=1]/default:ConnectedAP[@apName="AP3"]',
				],
				unexpectedQueries: ['//default:SubNetwork[@name="W1"]/default:ConnectedAP[@apName="AP2"]'],
			},
		// the project holds Default_Subnet only; both connections of W1 create Station_Bus
		'AP1 and AP2 created on Station_Bus → one Station_Bus with the type and neither description nor bit rate holding both, no W1':
			{
				sourceXml: icdThreeAccessPoints,
				targetXml: projectHoldingDefaultSubnet,
				landings: {
					AP1: { create: { name: 'Station_Bus' } },
					AP2: { create: { name: 'Station_Bus' } },
				},
				leftOut: [],
				expectedQueries: [
					'/default:SCL/default:Communication[count(default:SubNetwork)=3][default:SubNetwork[@name="Station_Bus"]][default:SubNetwork[@name="PB1"]][default:SubNetwork[@name="Default_Subnet"]][count(default:SubNetwork/default:ConnectedAP[@iedName][@apName])=4]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="Station_Bus"][@type="8-MMS"][not(@desc)][not(default:BitRate)][count(default:ConnectedAP)=2]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="Station_Bus"]/default:ConnectedAP[@iedName="TEMPLATE"][@apName="AP1"][@apUuid=//default:IED[@name="TEMPLATE"]/default:AccessPoint[@name="AP1"]/@uuid]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="Station_Bus"]/default:ConnectedAP[@iedName="TEMPLATE"][@apName="AP2"][@apUuid=//default:IED[@name="TEMPLATE"]/default:AccessPoint[@name="AP2"]/@uuid]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="PB1"][count(default:ConnectedAP)=1]/default:ConnectedAP[@apName="AP3"]',
				],
				unexpectedQueries: ['//default:SubNetwork[@name="W1"]'],
			},
		// the project holds Default_Subnet only; AP3's connection is not placed
		'AP3 left out → W1 added holding AP1 and AP2, no connection for AP3, PB1 not added': {
			sourceXml: icdThreeAccessPoints,
			targetXml: projectHoldingDefaultSubnet,
			landings: {},
			leftOut: ['AP3'],
			expectedQueries: [
				'/default:SCL/default:Communication[count(default:SubNetwork)=2][default:SubNetwork[@name="W1"]][default:SubNetwork[@name="Default_Subnet"]][count(default:SubNetwork/default:ConnectedAP[@iedName][@apName])=3]',
				'/default:SCL/default:Communication/default:SubNetwork[@name="W1"][@type="8-MMS"][count(default:ConnectedAP)=2]',
				'/default:SCL/default:Communication/default:SubNetwork[@name="W1"]/default:ConnectedAP[@iedName="TEMPLATE"][@apName="AP1"][@apUuid=//default:IED[@name="TEMPLATE"]/default:AccessPoint[@name="AP1"]/@uuid]',
				'/default:SCL/default:Communication/default:SubNetwork[@name="W1"]/default:ConnectedAP[@iedName="TEMPLATE"][@apName="AP2"][@apUuid=//default:IED[@name="TEMPLATE"]/default:AccessPoint[@name="AP2"]/@uuid]',
			],
			unexpectedQueries: [
				'//default:SubNetwork[@name="PB1"]',
				'//default:ConnectedAP[@apName="AP3"]',
			],
		},
		// the project holds IED Y and no Communication; every connection left out: nothing of the Communication is written
		'no Communication, every connection left out → the IED placed, no Communication written': {
			sourceXml: icdThreeAccessPoints,
			targetXml: projectWithoutCommunication,
			landings: {},
			leftOut: ['AP1', 'AP2', 'AP3'],
			expectedQueries: [
				'/default:SCL[count(default:Communication)=0]/default:IED[@name="TEMPLATE"]/default:AccessPoint[@name="AP1"]',
			],
		},
		// the project holds IED Y and no Communication; AP1 creates Station_Bus
		'no Communication, AP1 created on Station_Bus → one Communication holding W1 with AP2, PB1 with AP3 and Station_Bus with AP1':
			{
				sourceXml: icdThreeAccessPoints,
				targetXml: projectWithoutCommunication,
				landings: { AP1: { create: { name: 'Station_Bus' } } },
				leftOut: [],
				expectedQueries: [
					'/default:SCL[count(default:Communication)=1]/default:Communication[count(default:SubNetwork)=3][count(default:SubNetwork/default:ConnectedAP[@iedName][@apName])=3]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="W1"][@type="8-MMS"][@desc="vendor station bus"][count(default:BitRate)=1][count(default:ConnectedAP)=1]/default:ConnectedAP[@iedName="TEMPLATE"][@apName="AP2"][@apUuid=//default:IED[@name="TEMPLATE"]/default:AccessPoint[@name="AP2"]/@uuid]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="PB1"][@type="IP"][count(default:ConnectedAP)=1]/default:ConnectedAP[@iedName="TEMPLATE"][@apName="AP3"][@apUuid=//default:IED[@name="TEMPLATE"]/default:AccessPoint[@name="AP3"]/@uuid]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="Station_Bus"][@type="8-MMS"][not(@desc)][not(default:BitRate)][count(default:ConnectedAP)=1]/default:ConnectedAP[@iedName="TEMPLATE"][@apName="AP1"][@apUuid=//default:IED[@name="TEMPLATE"]/default:AccessPoint[@name="AP1"]/@uuid]',
				],
				unexpectedQueries: ['//default:SubNetwork[@name="W1"]/default:ConnectedAP[@apName="AP1"]'],
			},
		// the project W1 was renamed Bus_X and keeps the file W1's uuid as lineage: the default pairs by it, the created W1 is not merged into
		'AP1 created on W1, AP2 on the default, the project holding the file W1 as Bus_X → W1 added holding AP1 only, AP2 under Bus_X with its own settings':
			{
				sourceXml: icdThreeWithSubNetworkUuids,
				targetXml: projectHoldingBusXFromW1,
				landings: { AP1: { create: { name: 'W1' } } },
				leftOut: [],
				expectedQueries: [
					'/default:SCL/default:Communication[count(default:SubNetwork)=4][count(default:SubNetwork[@name="W1"])=1][count(default:SubNetwork/default:ConnectedAP[@iedName][@apName])=5]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="W1"][@type="8-MMS"][count(default:ConnectedAP)=1]/default:ConnectedAP[@iedName="TEMPLATE"][@apName="AP1"][@apUuid=//default:IED[@name="TEMPLATE"]/default:AccessPoint[@name="AP1"]/@uuid]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="Bus_X"][@desc="project station bus"][count(default:ConnectedAP)=2][count(default:BitRate)=1]/default:ConnectedAP[@iedName="TEMPLATE"][@apName="AP2"][@apUuid=//default:IED[@name="TEMPLATE"]/default:AccessPoint[@name="AP2"]/@uuid]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="PB1"][count(default:ConnectedAP)=1]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="W1"][@desc="vendor station bus"]/default:BitRate[.="10"]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="Bus_X"]/default:BitRate[.="100"]',
				],
				unexpectedQueries: [
					'//default:SubNetwork[@name="Bus_X"]/default:ConnectedAP[@apName="AP1"]',
				],
			},
	}

	async function act(params: SclTest.ActParams<LandingCase>): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const sourceQuery = await importSource({ project, xml: testCase.sourceXml, fileName: 'P1.icd' })
		const iedRef = await onlyIed({ sourceQuery })
		const anchor = await projectRoot(target.query)
		const connectionIds = await sourceConnectionIds({ sourceQuery })
		const subNetworks = await projectSubNetworks({ targetQuery: target.query })
		const connectionLandings = landingsOf({
			landings: testCase.landings,
			connectionIds,
			subNetworks,
		})
		const leftOut = new Set(
			testCase.leftOut.map((apName) => connectionIdOf({ connectionIds, apName })),
		)
		// built through a variable: the option is not yet on the verb's parameters
		const placeParams = {
			sourceQuery,
			iedRef,
			anchor,
			fileType: 'ICD',
			connectionLandings,
			leftOut,
		} as const
		await target.transaction(async function placeTheIed(tx) {
			await tx.lifecycle.instantiate.ied(placeParams)
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

/** The landings as the verb takes them: keyed by the record id of the source connection. */
function landingsOf(params: {
	landings: Record<string, LandingChoice>
	connectionIds: Map<string, string>
	subNetworks: Map<string, Scl.Ref<'SubNetwork'>>
}) {
	const { landings, connectionIds, subNetworks } = params
	return new Map(
		Object.entries(landings).map(([apName, choice]) => [
			connectionIdOf({ connectionIds, apName }),
			'create' in choice
				? choice
				: {
						existing:
							subNetworks.get(choice.existing.name) ??
							expect.fail(`the project holds no ${choice.existing.name}`),
					},
		]),
	)
}

/** The record id of the source connection of an access point. */
function connectionIdOf(params: { connectionIds: Map<string, string>; apName: string }): string {
	return (
		params.connectionIds.get(params.apName) ??
		expect.fail(`the source holds no connection of ${params.apName}`)
	)
}

/** The source's `ConnectedAP` record ids, by access point name. */
async function sourceConnectionIds(params: {
	sourceQuery: Core.Query<Config>
}): Promise<Map<string, string>> {
	const connections = await params.sourceQuery.getRecordsByTagName('ConnectedAP')
	return new Map(
		connections.map((record) => [readAttribute({ record, name: 'apName' }) ?? '', record.id]),
	)
}
