import baseP1AfterAnotherIed from './fixtures/icd-p1-version-1-after-another-ied-with-its-own-ied-uuid.xml?raw'
import baseP1AllConf from './fixtures/icd-p1-version-1-gse-settings-all-conf.xml?raw'
import baseP1 from './fixtures/icd-p1-version-1-kept-with-the-uuids-bay1-p1-names.xml?raw'
import baseP1UnboundInput from './fixtures/icd-p1-version-1-ptrc1-holding-an-unbound-input.xml?raw'
import baseP1WithoutIdentity from './fixtures/icd-p1-version-1-without-manufacturer-and-type.xml?raw'
import icdVersion2Ds1Fcda from './fixtures/icd-p1-version-2-ds1-gaining-an-fcda-gse-settings-all-conf.xml?raw'
import icdVersion2 from './fixtures/icd-p1-version-2-gaining-ptoc-ggio-and-lgos-2-dropping-ptrc.xml?raw'
import icdVersion2UuidsAllowing3 from './fixtures/icd-p1-version-2-keeping-the-uuids-of-version-1-allowing-3-lgos.xml?raw'
import icdVersion2Lgos1BehAllConf from './fixtures/icd-p1-version-2-lgos1-gaining-a-beh-value-gse-settings-all-conf.xml?raw'
import icdVersion2WithoutIdentity from './fixtures/icd-p1-version-2-without-manufacturer-and-type.xml?raw'
import projectWestDeletedDs1 from './fixtures/project-west-with-bay1-p1-having-deleted-ds1-and-gcb1-gse-settings-all-conf.xml?raw'
import projectWestPtrc1BoundToLNode from './fixtures/project-west-with-bay1-p1-ptrc1-bound-to-an-lnode-without-lineage.xml?raw'
import projectWestPtrc1BoundInput from './fixtures/project-west-with-bay1-p1-ptrc1-holding-a-bound-input.xml?raw'
import projectWestPtrc1SystemInput from './fixtures/project-west-with-bay1-p1-ptrc1-subscribed-by-the-system-tool.xml?raw'
import projectWestPtrc1NamedByInput from './fixtures/project-west-with-bay1-p1-ptrc1-without-lineage-and-an-input-of-bay2-p1-naming-it.xml?raw'
import projectWestPtrc1WithoutLineage from './fixtures/project-west-with-bay1-p1-ptrc1-without-lineage.xml?raw'
import projectWest from './fixtures/project-west-with-p1-placed-as-bay1-p1-and-bay2-p1-an-s-ied-and-a-copy.xml?raw'
import {
	atSuggestedAction,
	groupLines,
	reportOrFail,
	templateBaseUpdate,
} from './ied-template-base-test-steps'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

const BAY1_P1: Scl.Ref<'IED'> = { tagName: 'IED', id: 'bay1-p1' }

type BranchCase = SclTest.BaseXmlTestCase & { baseXml: string }

// An element the system tool made (no lineage) pairs with the base by its key: version 2 dropping it removes it, and
// what the system tool added inside it (an input, its binding to a source) never makes it a change of the project's.
describe('tx.lifecycle.apply - an element without a lineage that the newer version drops, given the base', () => {
	const testCases: SclTest.TestCases<BranchCase> = {
		'PTRC1 made without a lineage, version 2 dropping it, version 1 as its base → PTRC1 removed': {
			sourceXml: icdVersion2,
			targetXml: projectWestPtrc1WithoutLineage,
			baseXml: baseP1,
			unexpectedQueries: ['//default:IED[@name="BAY1_P1"]//default:LN[@lnClass="PTRC"]'],
		},
		'PTRC1 holding an input the system tool made, version 2 dropping it → PTRC1 removed, nothing waiting':
			{
				sourceXml: icdVersion2,
				targetXml: projectWestPtrc1SystemInput,
				baseXml: baseP1,
				unexpectedQueries: ['//default:IED[@name="BAY1_P1"]//default:LN[@lnClass="PTRC"]'],
			},
		'PTRC1 made without a lineage and an LNode bound to it, version 2 dropping PTRC1 → PTRC1 removed, the LNode released':
			{
				sourceXml: icdVersion2,
				targetXml: projectWestPtrc1BoundToLNode,
				baseXml: baseP1,
				expectedQueries: [
					'/default:SCL/default:Substation/default:VoltageLevel/default:Bay[@name="BAY1"]/default:LNode[@lnClass="PTRC"][@iedName="None"][not(@lnUuid)]',
				],
				unexpectedQueries: ['//default:IED[@name="BAY1_P1"]//default:LN[@lnClass="PTRC"]'],
			},
		'PTRC1 holding an input bound to a source, the base holding it unbound, version 2 dropping PTRC1 → PTRC1 removed, nothing waiting':
			{
				sourceXml: icdVersion2,
				targetXml: projectWestPtrc1BoundInput,
				baseXml: baseP1UnboundInput,
				unexpectedQueries: ['//default:IED[@name="BAY1_P1"]//default:LN[@lnClass="PTRC"]'],
			},
	}

	async function act(params: SclTest.ActParams<BranchCase>): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const lifecycle = await templateBaseUpdate({
			project,
			target,
			sourceXml: testCase.sourceXml,
			baseXml: testCase.baseXml,
			targetInstance: BAY1_P1,
		})
		const report = await reportOrFail(target.query.lifecycle.report(lifecycle))
		expect(groupLines(report).filter((line) => line.requiresDecision !== undefined)).toEqual([])
		await target.transaction(async function applyTheUpdate(tx) {
			await tx.lifecycle.apply({
				...lifecycle,
				report,
				resolution: { decisions: atSuggestedAction(report) },
			})
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

type UpdateCase = BranchCase & {
	/** The refusal key the update ends in, none: it is made. */
	expectedKey?: string
}

// No report to read decisions from: the update takes what the revision brings. What the project deleted and version 2
// left as version 1 had it stays deleted; what version 2 changed is the user's to decide, so the update refuses.
describe('tx.lifecycle.update.ied - what the project deleted, given the base and no decisions', () => {
	const testCases: SclTest.TestCases<UpdateCase> = {
		'DS1 and gcb1 deleted by the project, version 2 leaving them unchanged → neither written': {
			sourceXml: icdVersion2Lgos1BehAllConf,
			targetXml: projectWestDeletedDs1,
			baseXml: baseP1AllConf,
			unexpectedQueries: ['//default:IED[@name="BAY1_P1"]//default:DataSet'],
		},
		'PTRC1 made without a lineage, version 2 dropping it → PTRC1 removed': {
			sourceXml: icdVersion2,
			targetXml: projectWestPtrc1WithoutLineage,
			baseXml: baseP1,
			unexpectedQueries: ['//default:IED[@name="BAY1_P1"]//default:LN[@lnClass="PTRC"]'],
		},
		'DS1 deleted by the project, version 2 gaining an FCDA in it → refused DECISION_REQUIRED': {
			sourceXml: icdVersion2Ds1Fcda,
			targetXml: projectWestDeletedDs1,
			baseXml: baseP1AllConf,
			expectedKey: 'DECISION_REQUIRED',
			unexpectedQueries: ['//default:IED[@name="BAY1_P1"]//default:DataSet'],
		},
	}

	async function act(params: SclTest.ActParams<UpdateCase>): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const { sourceQuery, ref, anchor, targetInstance, baseQuery } = await templateBaseUpdate({
			project,
			target,
			sourceXml: testCase.sourceXml,
			baseXml: testCase.baseXml,
			targetInstance: BAY1_P1,
		})
		let key: string | undefined
		await target.transaction(async function updateTheIed(tx) {
			await tx.lifecycle.update
				.ied({ sourceQuery, iedRef: ref, anchor, fileType: 'ICD', targetInstance, baseQuery })
				.catch(function keyOf(error: unknown) {
					key = toDialecteError(error)?.key
				})
		})
		expect(key).toBe(testCase.expectedKey)
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// The base is a file of two IEDs: the IED the project's lineage names is missing, so the one named like version 2's
// is the base, never the first of the file.
describe('query.lifecycle.report - a base of two IEDs, the project lineage naming neither', () => {
	const testCases: SclTest.TestCases<BranchCase> = {
		'version 2 without uuids, a base holding OTHER then TEMPLATE → PTRC1 listed removed, found by the name':
			{
				sourceXml: icdVersion2,
				targetXml: projectWest,
				baseXml: baseP1AfterAnotherIed,
			},
	}

	async function act(params: SclTest.ActParams<BranchCase>): Promise<void> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const lifecycle = await templateBaseUpdate({
			project,
			target,
			sourceXml: testCase.sourceXml,
			baseXml: testCase.baseXml,
			targetInstance: BAY1_P1,
		})
		const report = await reportOrFail(target.query.lifecycle.report(lifecycle))
		expect(groupLines(report)).toContainEqual({
			change: 'removed',
			tagName: 'LN',
			requiresDecision: undefined,
		})
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// Neither file names its device: no file uuid, and no manufacturer or type on the IED. Nothing tells one device from
// another, so the base is refused.
describe('query.lifecycle.report - a base of a device naming no manufacturer, type or file', () => {
	const testCases: SclTest.TestCases<BranchCase> = {
		'version 2 and its base naming neither manufacturer nor type → refused REVISION_BASE_OTHER_FILE, reason template-base':
			{
				sourceXml: icdVersion2WithoutIdentity,
				targetXml: projectWest,
				baseXml: baseP1WithoutIdentity,
			},
	}

	async function act(params: SclTest.ActParams<BranchCase>): Promise<void> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const lifecycle = await templateBaseUpdate({
			project,
			target,
			sourceXml: testCase.sourceXml,
			baseXml: testCase.baseXml,
			targetInstance: BAY1_P1,
		})
		const outcome = await target.query.lifecycle.report(lifecycle).then(
			() => ({}),
			function refusalOf(error: unknown) {
				const refusal = toDialecteError(error)
				return {
					key: refusal?.key,
					reason: (refusal?.meta as { reason?: string } | undefined)?.reason,
				}
			},
		)
		expect(outcome).toEqual({ key: 'REVISION_BASE_OTHER_FILE', reason: 'template-base' })
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// The report lists, beside a removed element the system tool made (no lineage), the input of another IED naming its data.
describe('query.lifecycle.report - the referrers of an element without a lineage that the newer version drops', () => {
	const testCases: SclTest.TestCases<BranchCase> = {
		'PTRC1 made without a lineage, an input of BAY2_P1 naming its data → the removal and the input listed':
			{
				sourceXml: icdVersion2,
				targetXml: projectWestPtrc1NamedByInput,
				baseXml: baseP1,
				expectedQueries: ['//default:IED[@name="BAY1_P1"]//default:LN[@lnClass="PTRC"][@inst="1"]'],
			},
	}

	async function act(params: SclTest.ActParams<BranchCase>): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const lifecycle = await templateBaseUpdate({
			project,
			target,
			sourceXml: testCase.sourceXml,
			baseXml: testCase.baseXml,
			targetInstance: BAY1_P1,
		})
		const report = await reportOrFail(target.query.lifecycle.report(lifecycle))
		expect(
			groupLines(report)
				.filter((line) => line.requiresDecision !== undefined)
				.map((line) => `${line.tagName} ${line.change} ${line.requiresDecision}`),
		).toEqual(['LN removed changes-another-ied', 'ExtRef modified names-deleted-data'])
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// The device file's new version gains an LGOS2 carrying a uuid, the project holds its own LGOS2 (no lineage): given a base
// the walk adds the version's LGOS2, so the project's gives way, renumbered, where it would collide.
describe('tx.lifecycle.apply - a logical node the project made holding the key of one the new version gains, given the base', () => {
	const testCases: SclTest.TestCases<BranchCase> = {
		'version 2 gaining LGOS2 carrying a uuid, BAY1_P1 holding its own LGOS2 → the project s LGOS renumbered LGOS3, the version s LGOS2 added':
			{
				// version 2 keeps the uuids of version 1 and gains LGOS2; its IED declares maxGo 3, room for the project's own LGOS
				sourceXml: icdVersion2UuidsAllowing3,
				targetXml: projectWest,
				baseXml: baseP1,
				expectedQueries: [
					'//default:IED[@name="BAY1_P1"]//default:LDevice[@inst="LD0"]/default:LN[@lnClass="LGOS"][@inst="3"][@uuid="b1000000-0000-4000-8000-00000000000a"]',
					'//default:IED[@name="BAY1_P1"]//default:LDevice[@inst="LD0"]/default:LN[@lnClass="LGOS"][@inst="2"][@templateUuid="a9000000-0000-4000-8000-000000000002"]',
				],
			},
	}
	async function act(params: SclTest.ActParams<BranchCase>): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const lifecycle = await templateBaseUpdate({
			project,
			target,
			sourceXml: testCase.sourceXml,
			baseXml: testCase.baseXml,
			targetInstance: BAY1_P1,
		})
		const report = await reportOrFail(target.query.lifecycle.report(lifecycle))
		await target.transaction(async function applyTheUpdate(tx) {
			await tx.lifecycle.apply({
				...lifecycle,
				report,
				resolution: { decisions: atSuggestedAction(report) },
			})
		})
		return { assertOn: 'target' }
	}
	runSclTestCases.withExport({ testCases, act })
})
