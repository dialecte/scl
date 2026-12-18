import icdVersion2Allowing3 from './fixtures/icd-p1-version-2-gaining-ptoc-ggio-and-lgos-2-dropping-ptrc-allowing-3-lgos.xml?raw'
import icdVersion2 from './fixtures/icd-p1-version-2-gaining-ptoc-ggio-and-lgos-2-dropping-ptrc.xml?raw'
import projectWest from './fixtures/project-west-with-p1-placed-as-bay1-p1-and-bay2-p1-an-s-ied-and-a-copy.xml?raw'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import {
	importSource,
	onlyIed,
	projectRoot,
} from '@/v2019C1/extensions/lifecycle/apply/ied-placement-test-steps'
import { runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type {
	DecisionMap,
	DiffReport,
	GroupDecision,
} from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'

// The project's IEDs, by their record ids in the project fixture.
const BAY1_P1: Scl.Ref<'IED'> = { tagName: 'IED', id: 'bay1-p1' }

// What version 2 of the ICD changes in BAY1_P1, whatever the decisions accept of it: the IED kept (same uuid), its
// lineage now naming version 2's IED, PTOC1 added, PTRC1 removed, the settable value kept, the other following, the
// file recorded last, one connection for its access point with the project's address. BAY2_P1, placed from the same
// file, is left as it is.
const BAY1_P1_UPDATED = [
	'/default:SCL/default:IED[@name="BAY1_P1"][@uuid="b1000000-0000-4000-8000-000000000001"][@configVersion="2"][@templateUuid][not(@templateUuid="a2000000-0000-4000-8000-000000000001")]',
	'//default:IED[@name="BAY1_P1"]//default:LDevice[@inst="LD0"]/default:LN[@lnClass="PTOC"][@inst="1"][@templateUuid]',
	'//default:IED[@name="BAY1_P1"]//default:LN[@prefix="Q0"][@lnClass="XCBR"][@uuid="b1000000-0000-4000-8000-000000000007"]/default:DOI[@name="Pos"]/default:DAI[@name="setting"][default:Val="1"]',
	'//default:IED[@name="BAY1_P1"]//default:LN[@prefix="Q0"][@lnClass="XCBR"]/default:DOI[@name="Pos"]/default:DAI[@name="fixed"][default:Val="2"]',
	'//default:IED[@name="BAY1_P1"]/default:IEDSourceFiles[count(default:SclFileReference)=2]/default:SclFileReference[last()][@fileType="ICD"][@version="2"]',
	'/default:SCL/default:Communication/default:SubNetwork[@name="W1"][count(default:ConnectedAP[@iedName="BAY1_P1"])=1]/default:ConnectedAP[@iedName="BAY1_P1"][@apUuid="b1000000-0000-4000-8000-000000000002"]/default:Address/default:P[@type="IP"][.="10.0.1.1"]',
	'/default:SCL/default:IED[@name="BAY2_P1"][@templateUuid="c1000000-0000-4000-8000-000000000001"][@configVersion="1"]//default:LN[@lnClass="PTRC"][@uuid="b2000000-0000-4000-8000-000000000008"]',
]

// BAY1_P1 was placed from version 1 of the ICD: no lineage of it names an element of version 2 (imported anew, its
// uuids minted), so the update starts from the IED the consumer names.
describe('tx.lifecycle.apply - an IED updated from a new version of the ICD it was placed from, the file carrying no uuids', () => {
	const testCases: SclTest.TestCases = {
		'BAY1_P1, every group accepted → the IED kept and updated, its lineage naming version 2, one connection':
			{
				// version 2 drops PTRC1, gains PTOC1, changes both values of Q0XCBR1; BAY1_P1 holds version 1, addressed 10.0.1.1
				sourceXml: icdVersion2,
				targetXml: projectWest,
				expectedQueries: BAY1_P1_UPDATED,
				unexpectedQueries: ['//default:IED[@name="BAY1_P1"]//default:LN[@lnClass="PTRC"]'],
			},
	}

	async function act(
		params: SclTest.ActParams<SclTest.BaseXmlTestCase>,
	): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const lifecycle = await updateOf({ project, target, sourceXml: testCase.sourceXml })
		const report = await reportOrFail(target.query.lifecycle.report(lifecycle))
		await target.transaction(async function applyTheUpdate(tx) {
			await tx.lifecycle.apply({
				...lifecycle,
				report,
				resolution: { decisions: everyGroup({ report, decision: 'accept' }) },
			})
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// Under every-change no group is a default: one skipped writes nothing, the IED's lineage included.
describe('tx.lifecycle.apply - an IED update from a new ICD version under every-change, every group skipped', () => {
	const testCases: SclTest.TestCases = {
		'BAY1_P1 under every-change, every group skipped → nothing written, its lineage unchanged, no file recorded':
			{
				// BAY1_P1's lineage is a2000000-...-0001; version 2 names no element of it
				sourceXml: icdVersion2,
				targetXml: projectWest,
				expectedQueries: [
					'/default:SCL/default:IED[@name="BAY1_P1"][@uuid="b1000000-0000-4000-8000-000000000001"][@templateUuid="a2000000-0000-4000-8000-000000000001"][@configVersion="1"]',
					'//default:IED[@name="BAY1_P1"]//default:LN[@lnClass="PTRC"][@uuid="b1000000-0000-4000-8000-000000000008"]',
					'//default:IED[@name="BAY1_P1"]/default:IEDSourceFiles[count(default:SclFileReference)=1]',
				],
				unexpectedQueries: ['//default:IED[@name="BAY1_P1"]//default:LN[@lnClass="PTOC"]'],
			},
	}

	async function act(
		params: SclTest.ActParams<SclTest.BaseXmlTestCase>,
	): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const lifecycle = await updateOf({ project, target, sourceXml: testCase.sourceXml })
		const report = await reportOrFail(
			target.query.lifecycle.report({ ...lifecycle, decisionPolicy: 'every-change' }),
		)
		await target.transaction(async function applyTheUpdate(tx) {
			await tx.lifecycle.apply({
				...lifecycle,
				report,
				resolution: { decisions: everyGroup({ report, decision: 'skip' }) },
			})
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// Without a report, the recipe writes everything the version brings to the IED it starts from.
describe('tx.lifecycle.update.ied - an IED updated from a new version of the ICD it was placed from, the file carrying no uuids', () => {
	const testCases: SclTest.TestCases = {
		'BAY1_P1, no report → the IED kept and updated, its lineage naming version 2, one connection': {
			// version 2 drops PTRC1, gains PTOC1, changes both values of Q0XCBR1; BAY1_P1 holds version 1, addressed 10.0.1.1
			sourceXml: icdVersion2,
			targetXml: projectWest,
			expectedQueries: BAY1_P1_UPDATED,
			unexpectedQueries: ['//default:IED[@name="BAY1_P1"]//default:LN[@lnClass="PTRC"]'],
		},
	}

	async function act(
		params: SclTest.ActParams<SclTest.BaseXmlTestCase>,
	): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const { sourceQuery, ref, anchor, targetInstance } = await updateOf({
			project,
			target,
			sourceXml: testCase.sourceXml,
		})
		await target
			.transaction(async function updateTheIed(tx) {
				await tx.lifecycle.update.ied({
					sourceQuery,
					iedRef: ref,
					anchor,
					fileType: 'ICD',
					targetInstance,
				})
			})
			.catch(function refused(error: unknown): never {
				return expect.fail(`the update was refused: ${String(error)}`)
			})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// What the project holds that version 2 does not know stays its own: its LGOS2 is not the LGOS2 version 2 gains. The
// system tool chose its number, the device file names its own: the project's takes the next free one.
describe('tx.lifecycle.apply - an element the project made, beside one a new version of the ICD gains under its key', () => {
	const testCases: SclTest.TestCases = {
		'BAY1_P1 holding its own LGOS2, version 2 gaining LGOS2, each group at its suggested action → the project s LGOS renumbered LGOS3, version 2 s LGOS2 added under its own name':
			{
				// version 2 gains LGOS2; BAY1_P1's LGOS2 (b1000000-...-000a) carries no templateUuid
				sourceXml: icdVersion2Allowing3,
				targetXml: projectWest,
				expectedQueries: [
					'//default:IED[@name="BAY1_P1"]//default:LDevice[@inst="LD0"]/default:LN[@lnClass="LGOS"][@inst="3"][@uuid="b1000000-0000-4000-8000-00000000000a"][not(@templateUuid)]',
					'//default:IED[@name="BAY1_P1"]//default:LDevice[@inst="LD0"]/default:LN[@lnClass="LGOS"][@inst="2"][@templateUuid][not(@uuid="b1000000-0000-4000-8000-00000000000a")]',
					'//default:IED[@name="BAY1_P1"]//default:LDevice[@inst="LD0"][count(default:LN[@lnClass="LGOS"])=3]/default:LN[@lnClass="LGOS"][@templateUuid][not(@uuid="b1000000-0000-4000-8000-000000000009")][not(@uuid="b1000000-0000-4000-8000-00000000000a")]',
				],
			},
	}

	async function act(
		params: SclTest.ActParams<SclTest.BaseXmlTestCase>,
	): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const lifecycle = await updateOf({ project, target, sourceXml: testCase.sourceXml })
		const report = await reportOrFail(target.query.lifecycle.report(lifecycle))
		await target.transaction(async function applyTheUpdate(tx) {
			await tx.lifecycle.apply({
				...lifecycle,
				report,
				// no group named: each at its suggested action
				resolution: { decisions: new Map() },
			})
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// Version 2's GGIO1 reads the breaker as TEMPLATELD0/Q0XCBR1.Pos.stVal (ObjRef, valImport true): added to BAY1_P1, it
// names the device as the project names it.
describe('tx.lifecycle.apply - an object reference value a new version of the ICD adds', () => {
	const testCases: SclTest.TestCases = {
		'version 2 gaining GGIO1 naming TEMPLATELD0, each group at its suggested action → its value names BAY1_P1LD0':
			{
				// version 2's GGIO1 reads TEMPLATELD0/Q0XCBR1.Pos.stVal; the project names the device BAY1_P1
				sourceXml: icdVersion2,
				targetXml: projectWest,
				expectedQueries: [
					'//default:IED[@name="BAY1_P1"]//default:LN[@lnClass="GGIO"][@inst="1"]/default:DOI[@name="InRef1"]/default:DAI[@name="setSrcRef"][default:Val="BAY1_P1LD0/Q0XCBR1.Pos.stVal"]',
				],
			},
	}

	async function act(
		params: SclTest.ActParams<SclTest.BaseXmlTestCase>,
	): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const lifecycle = await updateOf({ project, target, sourceXml: testCase.sourceXml })
		const report = await reportOrFail(target.query.lifecycle.report(lifecycle))
		await target.transaction(async function applyTheUpdate(tx) {
			await tx.lifecycle.apply({
				...lifecycle,
				report,
				// no group named: each at its suggested action
				resolution: { decisions: new Map() },
			})
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

type RefusalCase = SclTest.BaseXmlTestCase & {
	targetInstance: Scl.Ref<'IED'>
	expected: { key: string; meta: unknown; detail: unknown }
}

// An update starts from an IED placed from a device file and carrying a lineage, never by its name.
describe('tx.lifecycle.update.ied - an update from an ICD started from an IED it cannot update', () => {
	const testCases: SclTest.TestCases<RefusalCase> = {
		'version 2, S1 (a specification IED placed from an ISD) → refused TARGET_INSTANCE_REQUIRED no-instance, nothing staged':
			{
				// S1 carries a templateUuid, its only source file an ISD
				sourceXml: icdVersion2,
				targetXml: projectWest,
				targetInstance: { tagName: 'IED', id: 's1' },
				expected: {
					key: 'TARGET_INSTANCE_REQUIRED',
					meta: { instances: [], named: { tagName: 'IED', id: 's1' }, reason: 'no-instance' },
					detail: expect.stringContaining('(no-instance)'),
				},
				expectedQueries: ['/default:SCL/default:IED[@name="S1"][count(*)=2]'],
			},
		'version 2, BAY3_P1 (a copy of the device, no lineage) → refused TARGET_INSTANCE_REQUIRED no-lineage, nothing staged':
			{
				// BAY3_P1 lists an ICD as its source file and carries no templateUuid
				sourceXml: icdVersion2,
				targetXml: projectWest,
				targetInstance: { tagName: 'IED', id: 'bay3-p1-copy' },
				expected: {
					key: 'TARGET_INSTANCE_REQUIRED',
					meta: {
						instances: [],
						named: { tagName: 'IED', id: 'bay3-p1-copy' },
						reason: 'no-lineage',
					},
					detail: expect.stringContaining('(no-lineage)'),
				},
				expectedQueries: [
					'/default:SCL/default:IED[@name="BAY3_P1"][@configVersion="1"][count(*)=2]',
				],
			},
	}

	async function act(params: SclTest.ActParams<RefusalCase>): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const sourceQuery = await importSource({ project, xml: testCase.sourceXml, fileName: 'P1.icd' })
		const iedRef = await onlyIed({ sourceQuery })
		const anchor = await projectRoot(target.query)
		// the refusal is compared after the transaction, an assertion inside it is wrapped in another error
		const outcomes: unknown[] = []
		await target.transaction(async function updateTheIed(tx) {
			const outcome = await tx.lifecycle.update
				.ied({
					sourceQuery,
					iedRef,
					anchor,
					fileType: 'ICD',
					targetInstance: testCase.targetInstance,
				})
				.then(
					() => ({}),
					function refusalOf(error: unknown) {
						const refusal = toDialecteError(error)
						return { key: refusal?.key, meta: refusal?.meta, detail: refusal?.detail }
					},
				)
			outcomes.push(outcome)
			expect(tx.getStagedOperations()).toEqual([])
		})
		expect(outcomes).toEqual([testCase.expected])
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

/** The update of BAY1_P1 from the case's ICD, imported as P1.icd. */
async function updateOf(params: {
	project: SclTest.ActParams<SclTest.BaseXmlTestCase>['project']
	target: NonNullable<SclTest.ActParams<SclTest.BaseXmlTestCase>['target']>
	sourceXml: string
}) {
	const { project, target, sourceXml } = params
	const sourceQuery = await importSource({ project, xml: sourceXml, fileName: 'P1.icd' })
	const ref = await onlyIed({ sourceQuery })
	const anchor = await projectRoot(target.query)
	return { verb: 'ied', sourceQuery, ref, anchor, targetInstance: BAY1_P1 } as const
}

/** The report, or the case fails on the refusal it got instead. */
async function reportOrFail(reported: Promise<DiffReport>): Promise<DiffReport> {
	return reported.catch(function refused(error: unknown): never {
		return expect.fail(`the report was refused: ${String(error)}`)
	})
}

/** The same decision on every group of the report. */
function everyGroup(params: { report: DiffReport; decision: GroupDecision }): DecisionMap {
	return new Map(
		params.report.instances
			.flatMap((instance) => instance.groups)
			.map((group) => [group.id, params.decision] as const),
	)
}
