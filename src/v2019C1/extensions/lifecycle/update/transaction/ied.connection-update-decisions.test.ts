import {
	accessPointOfSourceGse,
	sourceGroupIds,
	updateNamingGroups,
	updateWithoutDecisions,
} from './__tests__/connection-update-decisions-test-steps'
import {
	reportOfTheUpdate,
	skipsTheIedGroup,
	acceptsEveryGroup,
} from './connection-landings-test-steps'
import icdVersion2GainingAGse from './fixtures/icd-p1-version-2-keeping-the-uuids-ap1-gaining-a-gse-for-gcb1.xml?raw'
import icdVersion2ConfigVersion1GainingAGse from './fixtures/icd-p1-version-2-keeping-the-uuids-configversion-1-ap1-gaining-a-gse-for-gcb1.xml?raw'
import icdVersion2ConfigVersion1GainingSvc1AndAGse from './fixtures/icd-p1-version-2-keeping-the-uuids-configversion-1-ap1-gaining-svc1-its-smv-and-a-gse-for-gcb1.xml?raw'
import projectWest from './fixtures/project-west-with-p1-placed-as-bay1-p1-and-bay2-p1-an-s-ied-and-a-copy.xml?raw'

import { describe, expect } from 'vitest'

import { importSource } from '@/v2019C1/extensions/lifecycle/apply/ied-placement-test-steps'
import { runSclTestCases } from '@/v2019C1/test'

import type {
	ConnectionTag,
	NamedDecisions,
} from './__tests__/connection-update-decisions-test-steps.types'
import type { GroupDecider, UpdateParams } from './connection-landings-test-steps.types'
import type { DiffNode } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'

const GSE_OF_GCB1_UNDER_W1_AP1 =
	'/default:SCL/default:Communication/default:SubNetwork[@name="W1"]/default:ConnectedAP[@iedName="BAY1_P1"][@apName="AP1"]/default:GSE[@ldInst="LD0"][@cbName="gcb1"][@cbUuid=//default:IED[@name="BAY1_P1"]//default:GSEControl[@name="gcb1"]/@uuid]'
const ONE_SUBNETWORK_TWO_CONNECTED_APS =
	'/default:SCL/default:Communication[count(default:SubNetwork)=1][count(default:SubNetwork/default:ConnectedAP[@iedName][@apName])=2]'

type ReportedCase = SclTest.BaseXmlTestCase & {
	/** The connection groups the report lists (`<tag>:<source record id>`). */
	listedGroups: ConnectionTag[]
	/** How many groups the report lists whose primary is the IED. */
	iedGroups: number
}

// What the new version adds in a connection the project already holds is a change of its own, whether or not the IED
// node itself changed; the report is read, no document is exported.
describe('tx.lifecycle.report - what the new version adds in a held connection, listed beside the IED group', () => {
	const testCases: SclTest.TestCases<ReportedCase> = {
		// version 2 changes the configVersion of the IED and gains a GSE for gcb1 in AP1 on W1
		'H4: version 2 gaining a GSE for gcb1, the configVersion changed → GSE:<id> a group of its own, in no companion of the IED group':
			{
				sourceXml: icdVersion2GainingAGse,
				targetXml: projectWest,
				listedGroups: ['GSE'],
				iedGroups: 1,
			},
		// version 2 keeps the configVersion and gains svc1, its SMV and a GSE for gcb1 in AP1 on W1
		'H8: version 2 gaining svc1, its SMV and a GSE for gcb1 → groups SMV:<id> and GSE:<id>, no IED group':
			{
				sourceXml: icdVersion2ConfigVersion1GainingSvc1AndAGse,
				targetXml: projectWest,
				listedGroups: ['SMV', 'GSE'],
				iedGroups: 0,
			},
	}

	async function act(params: SclTest.ActParams<ReportedCase>): Promise<void> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const sourceQuery = await importSource({ project, xml: testCase.sourceXml, fileName: 'P1.icd' })
		const groups = await addedGroupsOf({ target, sourceQuery })
		const ids = await sourceGroupIds({ sourceQuery })
		expect(groups.map((group) => group.id)).toEqual(
			expect.arrayContaining(testCase.listedGroups.map((tag) => ids[tag])),
		)
		expect(groups.filter((group) => group.primary.tagName === 'IED')).toHaveLength(
			testCase.iedGroups,
		)
		// no companion of the IED's group carries the GSE
		const iedCompanionTags = groups
			.filter((group) => group.primary.tagName === 'IED')
			.flatMap((group) => group.companions.flatMap(tagsBelow))
		expect(iedCompanionTags).not.toContain('GSE')
	}

	runSclTestCases.withoutExport({ testCases, act })
})

type ExactCase = SclTest.BaseXmlTestCase & {
	/** The access point the added GSE sits in, in the source. */
	expectedAccessPoint: string
}

// With the IED node unchanged, the addition is the only change listed.
describe('tx.lifecycle.report - the only change a new version makes is a GSE in a held connection', () => {
	const testCases: SclTest.TestCases<ExactCase> = {
		// version 2 keeps the configVersion of the IED and only gains a GSE for gcb1 in AP1 on W1
		'H1: version 2 gaining a GSE for gcb1, the IED at the same configVersion → no IED group, one group GSE:<id> added, suggested accept, in AP1 of W1':
			{
				sourceXml: icdVersion2ConfigVersion1GainingAGse,
				targetXml: projectWest,
				expectedAccessPoint: 'AP1',
			},
	}

	async function act(params: SclTest.ActParams<ExactCase>): Promise<void> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const sourceQuery = await importSource({ project, xml: testCase.sourceXml, fileName: 'P1.icd' })
		const groups = await addedGroupsOf({ target, sourceQuery })
		const ids = await sourceGroupIds({ sourceQuery })
		expect(groups.map((group) => group.id)).toEqual([ids.GSE])
		expect(
			groups.map((group) => [group.change, group.suggestedAction, group.primary.tagName]),
		).toEqual([['added', 'accept', 'GSE']])
		const accessPoint = await accessPointOfSourceGse({ sourceQuery })
		expect(accessPoint).toBe(testCase.expectedAccessPoint)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

/**
 * The groups of the report of the update, but the project's own LGOS2, absent from version 2: the one removal group,
 * checked to be that logical node alone.
 */
async function addedGroupsOf(params: Pick<UpdateParams, 'target' | 'sourceQuery'>) {
	const report = await reportOfTheUpdate({ ...params, options: {} })
	const groups = report.instances.flatMap((instance) => instance.groups)
	const removed = groups.filter((group) => group.change === 'removed')
	expect(removed.map((group) => group.primary.tagName)).toEqual(['LN'])
	return groups.filter((group) => group.change !== 'removed')
}

function tagsBelow(node: DiffNode): string[] {
	return [node.tagName, ...node.children.flatMap(tagsBelow)]
}

type WrittenCase = SclTest.BaseXmlTestCase & {
	/** The decision of each group the report lists. */
	decide: GroupDecider
	/** The groups decided by id, built from the source records, beside the groups the report lists. */
	named: NamedDecisions
}

// A group the consumer skips is not written, and one it accepts is, whatever happens to the IED's group; with no
// decisions the default policy writes the group at its suggested action.
describe('tx.lifecycle.update.ied - what the new version adds in a held connection, written as its group is decided', () => {
	const testCases: SclTest.TestCases<WrittenCase> = {
		'H2: version 2 gaining a GSE for gcb1, its group skipped → AP1 connected on W1 without a GSE, no GSE in the document':
			{
				sourceXml: icdVersion2ConfigVersion1GainingAGse,
				targetXml: projectWest,
				decide: acceptsEveryGroup,
				named: { GSE: 'skip' },
				expectedQueries: [
					'/default:SCL/default:Communication/default:SubNetwork[@name="W1"]/default:ConnectedAP[@iedName="BAY1_P1"][@apName="AP1"][count(default:GSE)=0]',
				],
				unexpectedQueries: ['//default:GSE'],
			},
		'H3: version 2 gaining a GSE for gcb1, its group accepted → the GSE in AP1 of W1, one subnetwork and two connections':
			{
				sourceXml: icdVersion2ConfigVersion1GainingAGse,
				targetXml: projectWest,
				decide: acceptsEveryGroup,
				named: { GSE: 'accept' },
				expectedQueries: [GSE_OF_GCB1_UNDER_W1_AP1, ONE_SUBNETWORK_TWO_CONNECTED_APS],
			},
		'H4: version 2 gaining a GSE for gcb1 and a new configVersion, the IED group skipped and the GSE group accepted → the GSE written, configVersion stays 1':
			{
				sourceXml: icdVersion2GainingAGse,
				targetXml: projectWest,
				decide: skipsTheIedGroup,
				named: { GSE: 'accept' },
				expectedQueries: [
					GSE_OF_GCB1_UNDER_W1_AP1,
					'//default:IED[@name="BAY1_P1"][@configVersion="1"]',
				],
			},
		'H8: version 2 gaining svc1, its SMV and a GSE for gcb1, the GSE group skipped → svc1 and its SMV written, no GSE':
			{
				sourceXml: icdVersion2ConfigVersion1GainingSvc1AndAGse,
				targetXml: projectWest,
				decide: acceptsEveryGroup,
				named: { SMV: 'accept', GSE: 'skip' },
				expectedQueries: [
					'//default:IED[@name="BAY1_P1"]//default:SampledValueControl[@name="svc1"]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="W1"]/default:ConnectedAP[@iedName="BAY1_P1"][@apName="AP1"]/default:SMV[@ldInst="LD0"][@cbName="svc1"][@cbUuid=//default:IED[@name="BAY1_P1"]//default:SampledValueControl[@name="svc1"]/@uuid]',
				],
				unexpectedQueries: ['//default:GSE'],
			},
	}

	async function act(params: SclTest.ActParams<WrittenCase>): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const sourceQuery = await importSource({ project, xml: testCase.sourceXml, fileName: 'P1.icd' })
		const updateParams = { target, sourceQuery, options: {} }
		await updateNamingGroups({
			...updateParams,
			decide: testCase.decide,
			named: testCase.named,
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

type DefaultPolicyCase = SclTest.BaseXmlTestCase

// With no decisions the default policy writes each group at its suggested action.
describe('tx.lifecycle.update.ied - what the new version adds in a held connection, written with no decisions', () => {
	const testCases: SclTest.TestCases<DefaultPolicyCase> = {
		// version 2 keeps the configVersion of the IED and only gains a GSE for gcb1 in AP1 on W1
		'H5a: version 2 gaining a GSE for gcb1, no decisions under the default policy → the GSE written':
			{
				sourceXml: icdVersion2ConfigVersion1GainingAGse,
				targetXml: projectWest,
				expectedQueries: [GSE_OF_GCB1_UNDER_W1_AP1, ONE_SUBNETWORK_TWO_CONNECTED_APS],
			},
	}

	async function act(params: SclTest.ActParams<DefaultPolicyCase>): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const sourceQuery = await importSource({ project, xml: testCase.sourceXml, fileName: 'P1.icd' })
		await updateWithoutDecisions({ target, sourceQuery, options: {} })
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})
