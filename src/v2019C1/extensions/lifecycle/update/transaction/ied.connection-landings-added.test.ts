import {
	reportRefusal,
	skipsTheIedGroup,
	skipsAccessPointGroups,
	sourceChoices,
	updateAcceptingEveryGroup,
	updateDeciding,
} from './connection-landings-test-steps'
import { BAY1_P1 } from './connection-landings-test-steps.constants'
import icdVersion2AddingAp4 from './fixtures/icd-p1-version-2-keeping-the-uuids-adding-access-point-ap4.xml?raw'
import icdVersion2Ap1AlsoOnW2 from './fixtures/icd-p1-version-2-keeping-the-uuids-ap1-also-on-w2.xml?raw'
import icdVersion2GainingAGse from './fixtures/icd-p1-version-2-keeping-the-uuids-ap1-gaining-a-gse-for-gcb1.xml?raw'
import projectUnderDefaultSubnet from './fixtures/project-west-with-bay1-p1-connected-under-default-subnet.xml?raw'
import projectWest from './fixtures/project-west-with-p1-placed-as-bay1-p1-and-bay2-p1-an-s-ied-and-a-copy.xml?raw'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import {
	importSource,
	onlyIed,
	projectRoot,
} from '@/v2019C1/extensions/lifecycle/apply/ied-placement-test-steps'
import { runSclTestCases } from '@/v2019C1/test'

import type { LandingChoices } from './connection-landings-test-steps.types'
import type { SclTest } from '@/v2019C1/test'

type AddedCase = SclTest.BaseXmlTestCase & { choices: LandingChoices }

// An access point the new version adds is connected where the consumer landed its connection, else by default, and only
// when the access point itself is added.
describe('tx.lifecycle.update.ied - the connection of an access point the update adds', () => {
	const testCases: SclTest.TestCases<AddedCase> = {
		// AP1 is connected under Default_Subnet; version 2 adds AP4 with a connection on W1
		'AP1 connected under Default_Subnet, version 2 adding AP4, AP4 landed on Default_Subnet → AP4 connected under Default_Subnet, no W1 added':
			{
				sourceXml: icdVersion2AddingAp4,
				targetXml: projectUnderDefaultSubnet,
				choices: { landedOn: { AP4: 'Default_Subnet' } },
				expectedQueries: [
					'/default:SCL/default:Communication[count(default:SubNetwork)=1][count(default:SubNetwork/default:ConnectedAP[@iedName][@apName])=3]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="Default_Subnet"]/default:ConnectedAP[@iedName="BAY1_P1"][@apName="AP4"][@apUuid=//default:IED[@name="BAY1_P1"]/default:AccessPoint[@name="AP4"]/@uuid][default:Address/default:P[.="10.0.0.4"]]',
				],
				unexpectedQueries: ['//default:SubNetwork[@name="W1"]'],
			},
	}

	async function act(params: SclTest.ActParams<AddedCase>): Promise<SclTest.ActResult> {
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

// The connection of an access point whose own group the consumer skips is not written: the access point is not added.
describe('tx.lifecycle.update.ied - the connection of an access point the update adds, its group skipped', () => {
	const testCases: SclTest.TestCases<AddedCase> = {
		'AP1 connected under Default_Subnet, version 2 adding AP4, the group of AP4 skipped → no AP4, no connection for it, AP1 kept':
			{
				sourceXml: icdVersion2AddingAp4,
				targetXml: projectUnderDefaultSubnet,
				choices: {},
				expectedQueries: [
					'/default:SCL/default:Communication[count(default:SubNetwork)=1][count(default:SubNetwork/default:ConnectedAP[@iedName][@apName])=2]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="Default_Subnet"]/default:ConnectedAP[@iedName="BAY1_P1"][@apName="AP1"]',
				],
				unexpectedQueries: [
					'//default:ConnectedAP[@apName="AP4"]',
					'//default:IED[@name="BAY1_P1"]/default:AccessPoint[@name="AP4"]',
				],
			},
	}

	async function act(params: SclTest.ActParams<AddedCase>): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const sourceQuery = await importSource({ project, xml: testCase.sourceXml, fileName: 'P1.icd' })
		const options = await sourceChoices({
			sourceQuery,
			targetQuery: target.query,
			choices: testCase.choices,
		})
		await updateDeciding({ target, sourceQuery, options, decide: skipsAccessPointGroups })
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// The connection of an access point the update adds is written with the access point when the IED's own group is skipped.
describe('tx.lifecycle.update.ied - the connection of an access point the update adds, the IED group skipped', () => {
	const testCases: SclTest.TestCases<AddedCase> = {
		'AP1 connected under Default_Subnet, version 2 adding AP4, the IED group skipped → AP4 added and connected under a W1 added, AP1 kept':
			{
				sourceXml: icdVersion2AddingAp4,
				targetXml: projectUnderDefaultSubnet,
				choices: {},
				expectedQueries: [
					'/default:SCL/default:Communication[count(default:SubNetwork)=2][count(default:SubNetwork/default:ConnectedAP[@iedName][@apName])=3]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="W1"][count(default:ConnectedAP)=1]/default:ConnectedAP[@iedName="BAY1_P1"][@apName="AP4"][@apUuid=//default:IED[@name="BAY1_P1"]/default:AccessPoint[@name="AP4"]/@uuid][default:Address/default:P[.="10.0.0.4"]]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="Default_Subnet"]/default:ConnectedAP[@iedName="BAY1_P1"][@apName="AP1"]',
					'//default:IED[@name="BAY1_P1"]/default:AccessPoint[@name="AP4"]',
				],
			},
	}

	async function act(params: SclTest.ActParams<AddedCase>): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const sourceQuery = await importSource({ project, xml: testCase.sourceXml, fileName: 'P1.icd' })
		const options = await sourceChoices({
			sourceQuery,
			targetQuery: target.query,
			choices: testCase.choices,
		})
		await updateDeciding({ target, sourceQuery, options, decide: skipsTheIedGroup })
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// A left-out id no connection carries is ignored: the update goes on as if it was not named.
describe('tx.lifecycle.update.ied - a left-out id naming no connection', () => {
	const testCases: SclTest.TestCases<AddedCase> = {
		'AP1 connected under W1, version 2 gaining a GSE, an unknown id left out → no refusal, the GSE added in the connection, nothing else written':
			{
				sourceXml: icdVersion2GainingAGse,
				targetXml: projectWest,
				choices: { unknownLeftOut: ['no-such-record'] },
				expectedQueries: [
					'/default:SCL/default:Communication[count(default:SubNetwork)=1][count(default:SubNetwork/default:ConnectedAP[@iedName][@apName])=2]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="W1"]/default:ConnectedAP[@iedName="BAY1_P1"][@apName="AP1"][@apUuid=//default:IED[@name="BAY1_P1"]/default:AccessPoint[@name="AP1"]/@uuid][default:Address/default:P[.="10.0.1.1"]]/default:GSE[@cbName="gcb1"]',
				],
			},
	}

	async function act(params: SclTest.ActParams<AddedCase>): Promise<SclTest.ActResult> {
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

type RefusedCase = SclTest.BaseXmlTestCase & {
	choices: LandingChoices
	reason: string
}

// A landing the file cannot have is refused at the entry of the update, before the IED's tree is touched.
describe('tx.lifecycle.update.ied - a landing refused', () => {
	const testCases: SclTest.TestCases<RefusedCase> = {
		'version 2 adding AP4, AP4 created on W1, the project holding W1 → refused name-taken, nothing staged':
			{
				sourceXml: icdVersion2AddingAp4,
				targetXml: projectWest,
				choices: { created: { AP4: 'W1' } },
				reason: 'name-taken',
			},
		'version 2 changing the IED, AP1 landed on W1 and left out → refused landed-and-left-out, nothing staged':
			{
				sourceXml: icdVersion2GainingAGse,
				targetXml: projectWest,
				choices: { landedOn: { AP1: 'W1' }, leftOut: ['AP1'] },
				reason: 'landed-and-left-out',
			},
		'AP1 connected under Default_Subnet, version 2 putting AP1 also on W2, W2 landed on Default_Subnet → refused access-point-landed-twice, nothing staged':
			{
				sourceXml: icdVersion2Ap1AlsoOnW2,
				targetXml: projectUnderDefaultSubnet,
				choices: { landedOn: { 'AP1@W2': 'Default_Subnet' } },
				reason: 'access-point-landed-twice',
			},
	}

	async function act(params: SclTest.ActParams<RefusedCase>): Promise<void> {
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
		const updateParams = {
			sourceQuery,
			iedRef,
			anchor,
			fileType: 'ICD',
			targetInstance: BAY1_P1,
			...options,
		} as const
		const outcome = await target.transaction(async function updateRefused(tx) {
			const refusal = await tx.lifecycle.update.ied(updateParams).then(
				() => undefined,
				(error: unknown) => toDialecteError(error),
			)
			return { refusal, staged: tx.getStagedOperations().length }
		})
		expect({
			key: outcome.refusal?.key,
			reason: outcome.refusal?.meta?.reason,
			connection: (outcome.refusal?.meta?.connection as { id?: string } | undefined)?.id,
			staged: outcome.staged,
		}).toEqual({
			key: 'CONNECTION_LANDING_REFUSED',
			reason: testCase.reason,
			connection: [...(options.connectionLandings?.keys() ?? [])][0],
			staged: 0,
		})
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// What the apply refuses, the report refuses with the same reason: nothing is listed for a landing the apply would not write.
describe('tx.lifecycle.report - a landing the update refuses', () => {
	const testCases: SclTest.TestCases<RefusedCase> = {
		'version 2 adding AP4, AP4 created on W1, the project holding W1 → report refused name-taken': {
			sourceXml: icdVersion2AddingAp4,
			targetXml: projectWest,
			choices: { created: { AP4: 'W1' } },
			reason: 'name-taken',
		},
		'version 2 changing the IED, AP1 landed on W1 and left out → report refused landed-and-left-out':
			{
				sourceXml: icdVersion2GainingAGse,
				targetXml: projectWest,
				choices: { landedOn: { AP1: 'W1' }, leftOut: ['AP1'] },
				reason: 'landed-and-left-out',
			},
		'AP1 connected under Default_Subnet, version 2 putting AP1 also on W2, W2 landed on Default_Subnet → report refused access-point-landed-twice':
			{
				sourceXml: icdVersion2Ap1AlsoOnW2,
				targetXml: projectUnderDefaultSubnet,
				choices: { landedOn: { 'AP1@W2': 'Default_Subnet' } },
				reason: 'access-point-landed-twice',
			},
	}

	async function act(params: SclTest.ActParams<RefusedCase>): Promise<void> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const sourceQuery = await importSource({ project, xml: testCase.sourceXml, fileName: 'P1.icd' })
		const options = await sourceChoices({
			sourceQuery,
			targetQuery: target.query,
			choices: testCase.choices,
		})
		const refusal = await reportRefusal({ target, sourceQuery, options })
		expect({
			key: refusal?.key,
			reason: refusal?.meta?.reason,
			connection: (refusal?.meta?.connection as { id?: string } | undefined)?.id,
		}).toEqual({
			key: 'CONNECTION_LANDING_REFUSED',
			reason: testCase.reason,
			connection: [...(options.connectionLandings?.keys() ?? [])][0],
		})
	}

	runSclTestCases.withoutExport({ testCases, act })
})
