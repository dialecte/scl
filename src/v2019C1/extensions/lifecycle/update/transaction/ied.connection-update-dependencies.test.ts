import {
	applyLeavingOutRefusal,
	applyUnderEveryChangeWithoutDecisions,
	groupIdOf,
	groupsOf,
	reportOfTheUpdateUnder,
	updateNamingGroups,
	updateNamingGroupsRefusal,
} from './__tests__/connection-update-dependencies-test-steps'
import icdAddressGainingAP from './fixtures/icd-p1-version-2-keeping-the-uuids-configversion-1-ap1-address-gaining-a-p.xml?raw'
import icdVersion2ConfigVersion1GainingAGse from './fixtures/icd-p1-version-2-keeping-the-uuids-configversion-1-ap1-gaining-a-gse-for-gcb1.xml?raw'
import icdGainingGcb2AndItsGseWithoutCbUuid from './fixtures/icd-p1-version-2-keeping-the-uuids-configversion-1-ap1-gaining-gcb2-and-its-gse-without-cb-uuid.xml?raw'
import icdGainingGcb2AndItsGse from './fixtures/icd-p1-version-2-keeping-the-uuids-configversion-1-ap1-gaining-gcb2-and-its-gse.xml?raw'
import icdVersion2ConfigVersion1GainingSvc1AndAGse from './fixtures/icd-p1-version-2-keeping-the-uuids-configversion-1-ap1-gaining-svc1-its-smv-and-a-gse-for-gcb1.xml?raw'
import projectWest from './fixtures/project-west-with-p1-placed-as-bay1-p1-and-bay2-p1-an-s-ied-and-a-copy.xml?raw'

import { describe, expect } from 'vitest'

import { importSource } from '@/v2019C1/extensions/lifecycle/apply/ied-placement-test-steps'
import { runSclTestCases } from '@/v2019C1/test'

import type {
	GroupRef,
	NamedGroup,
} from './__tests__/connection-update-dependencies-test-steps.types'
import type { SclTest } from '@/v2019C1/test'

const GCB2: GroupRef = { tag: 'GSEControl', name: 'gcb2' }
const GSE_OF_GCB1: GroupRef = { tag: 'GSE', name: 'gcb1' }
const GSE_OF_GCB2: GroupRef = { tag: 'GSE', name: 'gcb2' }
const SVC1: GroupRef = { tag: 'SampledValueControl', name: 'svc1' }
const SMV_OF_SVC1: GroupRef = { tag: 'SMV', name: 'svc1' }
const GATEWAY_P: GroupRef = { tag: 'P', name: 'IP-GATEWAY' }

const HELD_AP1_ADDRESS =
	'/default:SCL/default:Communication/default:SubNetwork[@name="W1"]/default:ConnectedAP[@iedName="BAY1_P1"][@apName="AP1"]/default:Address'

type DependencyCase = SclTest.BaseXmlTestCase & {
	/** The group whose dependencies the report lists. */
	group: GroupRef
	/** The groups it depends on, told by their source records. */
	dependsOn: GroupRef[]
}

// A GSE or an SMV needs the control block it names: the report says so, by cbUuid or by ldInst and cbName.
describe('tx.lifecycle.report - a GSE or an SMV a new version adds, and the control block it names', () => {
	const testCases: SclTest.TestCases<DependencyCase> = {
		'H6a: version 2 gaining gcb2 and its GSE naming it by cbUuid → GSE:<id> depends on GSEControl:<id of gcb2>':
			{
				sourceXml: icdGainingGcb2AndItsGse,
				targetXml: projectWest,
				group: GSE_OF_GCB2,
				dependsOn: [GCB2],
			},
		'H7: version 2 gaining gcb2 and its GSE naming it by ldInst and cbName only → GSE:<id> depends on GSEControl:<id of gcb2>':
			{
				sourceXml: icdGainingGcb2AndItsGseWithoutCbUuid,
				targetXml: projectWest,
				group: GSE_OF_GCB2,
				dependsOn: [GCB2],
			},
		'H9: version 2 gaining svc1, its SMV and a GSE for gcb1 → SMV:<id> depends on SampledValueControl:<id of svc1>':
			{
				sourceXml: icdVersion2ConfigVersion1GainingSvc1AndAGse,
				targetXml: projectWest,
				group: SMV_OF_SVC1,
				dependsOn: [SVC1],
			},
		'H10: version 2 gaining a gateway P in the Address of AP1 → P:<id> a group of its own, depending on nothing':
			{
				sourceXml: icdAddressGainingAP,
				targetXml: projectWest,
				group: GATEWAY_P,
				dependsOn: [],
			},
	}

	async function act(params: SclTest.ActParams<DependencyCase>): Promise<void> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const sourceQuery = await importSource({ project, xml: testCase.sourceXml, fileName: 'P1.icd' })
		const report = await reportOfTheUpdateUnder({ target, sourceQuery })
		const id = await groupIdOf({ sourceQuery, group: testCase.group })
		const listed = groupsOf(report).find((group) => group.id === id)
		const expectedIds = await Promise.all(
			testCase.dependsOn.map((group) => groupIdOf({ sourceQuery, group })),
		)
		expect(listed?.dependsOn).toEqual(expectedIds)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

type RefusedCase = SclTest.BaseXmlTestCase & {
	/** The groups named by their source records, beside every group the report lists, accepted. */
	named: NamedGroup[]
}

// An address accepted whose control block is skipped would name a control block the project does not hold.
describe('tx.lifecycle.update.ied - a GSE or an SMV accepted while the control block it names is skipped', () => {
	const testCases: SclTest.TestCases<RefusedCase> = {
		'H6a: gcb2 and its GSE (cbUuid) added, the GSE accepted and gcb2 skipped → refused DECISION_DEPENDENCY_SKIPPED, nothing staged':
			{
				sourceXml: icdGainingGcb2AndItsGse,
				targetXml: projectWest,
				named: [
					{ ...GSE_OF_GCB2, action: 'accept' },
					{ ...GCB2, action: 'skip' },
				],
				unexpectedQueries: ['//default:GSEControl[@name="gcb2"]', '//default:GSE[@cbName="gcb2"]'],
			},
		'H7: gcb2 and its GSE (ldInst and cbName only) added, the GSE accepted and gcb2 skipped → refused DECISION_DEPENDENCY_SKIPPED, nothing staged':
			{
				sourceXml: icdGainingGcb2AndItsGseWithoutCbUuid,
				targetXml: projectWest,
				named: [
					{ ...GSE_OF_GCB2, action: 'accept' },
					{ ...GCB2, action: 'skip' },
				],
				unexpectedQueries: ['//default:GSEControl[@name="gcb2"]', '//default:GSE[@cbName="gcb2"]'],
			},
		'H9: svc1 and its SMV added, the SMV accepted and svc1 skipped → refused DECISION_DEPENDENCY_SKIPPED, nothing staged':
			{
				sourceXml: icdVersion2ConfigVersion1GainingSvc1AndAGse,
				targetXml: projectWest,
				named: [
					{ ...SMV_OF_SVC1, action: 'accept' },
					{ ...SVC1, action: 'skip' },
				],
				unexpectedQueries: ['//default:SampledValueControl', '//default:SMV'],
			},
	}

	async function act(params: SclTest.ActParams<RefusedCase>): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const sourceQuery = await importSource({ project, xml: testCase.sourceXml, fileName: 'P1.icd' })
		const refusal = await updateNamingGroupsRefusal({ target, sourceQuery, named: testCase.named })
		expect(refusal?.key).toBe('DECISION_DEPENDENCY_SKIPPED')
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

type WrittenCase = SclTest.BaseXmlTestCase & {
	/** The groups named by their source records, beside every group the report lists, accepted. */
	named: NamedGroup[]
}

// The control block alone is valid, and a skipped addition is written nowhere in a held connection.
describe('tx.lifecycle.update.ied - what a new version adds in a held connection, written as each group is decided', () => {
	const testCases: SclTest.TestCases<WrittenCase> = {
		'H6b: gcb2 and its GSE added, gcb2 accepted and its GSE skipped → gcb2 written, no GSE for gcb2, the GSE for gcb1 written':
			{
				sourceXml: icdGainingGcb2AndItsGse,
				targetXml: projectWest,
				named: [
					{ ...GCB2, action: 'accept' },
					{ ...GSE_OF_GCB2, action: 'skip' },
				],
				expectedQueries: [
					'//default:IED[@name="BAY1_P1"]//default:LN0/default:GSEControl[@name="gcb2"]',
					'//default:ConnectedAP[@iedName="BAY1_P1"][@apName="AP1"]/default:GSE[@cbName="gcb1"]',
				],
				unexpectedQueries: ['//default:GSE[@cbName="gcb2"]'],
			},
		'H10: a gateway P added in the Address of AP1, its group skipped, every other accepted → the held Address does not hold it, the project s own P kept':
			{
				sourceXml: icdAddressGainingAP,
				targetXml: projectWest,
				named: [{ ...GATEWAY_P, action: 'skip' }],
				expectedQueries: [`${HELD_AP1_ADDRESS}/default:P[@type="IP"][.="10.0.1.1"]`],
				unexpectedQueries: [`${HELD_AP1_ADDRESS}/default:P[@type="IP-GATEWAY"]`],
			},
	}

	async function act(params: SclTest.ActParams<WrittenCase>): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const sourceQuery = await importSource({ project, xml: testCase.sourceXml, fileName: 'P1.icd' })
		await updateNamingGroups({ target, sourceQuery, named: testCase.named })
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// Under every-change no group is a default: nothing is written until each one is decided.
describe('tx.lifecycle.apply - the GSE a new version adds in a held connection, under every-change', () => {
	const testCases: SclTest.TestCases = {
		'H5b: version 2 gaining a GSE for gcb1, no decisions → the report needs decisions, no GSE written':
			{
				sourceXml: icdVersion2ConfigVersion1GainingAGse,
				targetXml: projectWest,
				unexpectedQueries: ['//default:GSE'],
			},
	}

	async function act(
		params: SclTest.ActParams<SclTest.BaseXmlTestCase>,
	): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const sourceQuery = await importSource({ project, xml: testCase.sourceXml, fileName: 'P1.icd' })
		const result = await applyUnderEveryChangeWithoutDecisions({ target, sourceQuery })
		expect(result.report.needsDecisions).toBe(true)
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

describe('tx.lifecycle.apply - the decisions leave the GSE a new version adds out, under every-change', () => {
	const testCases: SclTest.TestCases = {
		'H5c: version 2 gaining a GSE for gcb1, the decisions naming every other group → refused DECISION_REQUIRED naming GSE:<id>, no GSE written':
			{
				sourceXml: icdVersion2ConfigVersion1GainingAGse,
				targetXml: projectWest,
				unexpectedQueries: ['//default:GSE'],
			},
	}

	async function act(
		params: SclTest.ActParams<SclTest.BaseXmlTestCase>,
	): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const sourceQuery = await importSource({ project, xml: testCase.sourceXml, fileName: 'P1.icd' })
		const refusal = await applyLeavingOutRefusal({ target, sourceQuery, leaveOut: [GSE_OF_GCB1] })
		expect(refusal?.key).toBe('DECISION_REQUIRED')
		const gseId = await groupIdOf({ sourceQuery, group: GSE_OF_GCB1 })
		expect(refusal?.meta).toMatchObject({ groupIds: [gseId] })
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})
