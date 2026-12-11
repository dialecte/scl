import ggio2Ind1WithoutStVal from '../../update/transaction/fixtures/icd-p3-version-2-ggio2-ind1-without-st-val.xml?raw'
import ggio2WithoutInd1 from '../../update/transaction/fixtures/icd-p3-version-2-ggio2-type-without-ind1.xml?raw'
import xcbr1AsXswiKeepingUuids from '../../update/transaction/fixtures/icd-p3-version-2-keeping-the-uuids-xcbr1-as-xswi.xml?raw'
import ptrcWithoutTrMod from '../../update/transaction/fixtures/icd-p3-version-2-ptrc-type-without-tr-mod.xml?raw'
import posWithoutCtlModel from '../../update/transaction/fixtures/icd-p3-version-2-xcbr-pos-without-ctl-model.xml?raw'
import xcbrWithoutPosAndGgio2Ind1WithoutStVal from '../../update/transaction/fixtures/icd-p3-version-2-xcbr-type-without-pos-and-ggio2-ind1-without-st-val.xml?raw'
import xcbrWithoutPos from '../../update/transaction/fixtures/icd-p3-version-2-xcbr-type-without-pos.xml?raw'
import xcbr1RetypedWithoutPos from '../../update/transaction/fixtures/icd-p3-version-2-xcbr1-retyped-to-a-type-also-without-pos.xml?raw'
import projectWithS1 from '../../update/transaction/fixtures/project-north-with-q1-p3-from-version-1-and-s1-specifying-its-ptrc-lnodes.xml?raw'
import projectCilo1OwnDas from '../../update/transaction/fixtures/project-north-with-q1-p3-from-version-1-its-cilo1-lnode-mapping-a-do-to-ggio1-and-das-of-their-own-to-ggio2.xml?raw'
import projectCilo1DasFollowingDo from '../../update/transaction/fixtures/project-north-with-q1-p3-from-version-1-its-cilo1-lnode-mapping-a-do-whose-das-follow-it.xml?raw'
import projectMappingData from '../../update/transaction/fixtures/project-north-with-q1-p3-from-version-1-its-lnodes-mapping-data-and-sub1.xml?raw'
import projectXcbrAlreadyWithoutPos from '../../update/transaction/fixtures/project-north-with-q1-p3-from-version-1-its-xcbr-type-already-without-pos.xml?raw'
import projectXcbr1NamingGgio2First from '../../update/transaction/fixtures/project-north-with-q1-p3-from-version-1-its-xcbr1-lnode-naming-data-of-ggio2-before-its-own.xml?raw'

import { describe, expect } from 'vitest'

import {
	reportOrFail,
	templateBaseUpdate,
} from '@/v2019C1/extensions/lifecycle/update/transaction/ied-template-base-test-steps'
import { runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { DiffReport } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { ImplementationConflicts } from '@/v2019C1/extensions/lifecycle/layers/ied/implementation-conflicts.types'
import type { SclTest } from '@/v2019C1/test'

const Q1_P3: Scl.Ref<'IED'> = { tagName: 'IED', id: 'q1-p3' }
const XCBR1: Scl.Ref<'LN'> = { tagName: 'LN', id: 'ln-xcbr1' }
const GGIO1: Scl.Ref<'LN'> = { tagName: 'LN', id: 'ln-ggio1' }
const GGIO2: Scl.Ref<'LN'> = { tagName: 'LN', id: 'ln-ggio2' }
const PTRC1: Scl.Ref<'LN'> = { tagName: 'LN', id: 'ln-ptrc1' }
const PTRC2: Scl.Ref<'LN'> = { tagName: 'LN', id: 'ln-ptrc2' }

// An IED update lists each LNode whose implementing logical node the update leaves short of what it specifies, the
// binding kept, with the groups bringing it. A group is named here by its primary: `<tag> <project element id>`.
describe('query.lifecycle.report - the LNodes an IED update leaves short of their specification', () => {
	type TestCase = SclTest.BaseXmlTestCase & { expected: ImplementationConflicts | undefined }

	const testCases: SclTest.TestCases<TestCase> = {
		'XCBR1 bound with DOS Pos, the new XCBR type without Pos → one conflict on the XCBR1 LNode, data-missing for DOS Pos, the group of the XCBR1 type change':
			{
				// the DAS ctlModel below DOS Pos is not listed: one mismatch per record, at the topmost failing one
				sourceXml: xcbrWithoutPos,
				targetXml: projectMappingData,
				expected: {
					lost: [],
					specifications: [
						{
							lnode: { tagName: 'LNode', id: 'lnode-xcbr1' },
							logicalNode: XCBR1,
							ied: 'Q1_P3',
							mismatches: [
								{
									kind: 'data-missing',
									data: { tagName: 'DOS', id: 'dos-pos' },
									logicalNode: XCBR1,
									dataPath: ['Pos'],
								},
							],
							groupIds: ['LN ln-xcbr1'],
						},
					],
				},
			},
		'a DAS ctlModel under DOS Pos, Pos kept but its data object type without ctlModel → one mismatch naming the DAS, the DOS not listed':
			{
				// version 2's P3_DPC holds stVal only
				sourceXml: posWithoutCtlModel,
				targetXml: projectMappingData,
				expected: {
					lost: [],
					specifications: [
						{
							lnode: { tagName: 'LNode', id: 'lnode-xcbr1' },
							logicalNode: XCBR1,
							ied: 'Q1_P3',
							mismatches: [
								{
									kind: 'data-missing',
									data: { tagName: 'DAS', id: 'das-ctl-model' },
									logicalNode: XCBR1,
									dataPath: ['Pos', 'ctlModel'],
								},
							],
							groupIds: ['LN ln-xcbr1'],
						},
					],
				},
			},
		'GGIO1 and CILO1 mapping data to GGIO2 Ind1, the new GGIO2 type without Ind1 → GGIO1 then CILO1, each mismatch on GGIO2, the GGIO2 group only':
			{
				// GGIO1's own type is not retyped: its DOS Ind reads GGIO2; CILO1 is on no IED, its DAS stVal mapped to
				// GGIO2's Ind1.stVal, so its conflict carries no logical node and no IED
				sourceXml: ggio2WithoutInd1,
				targetXml: projectMappingData,
				expected: {
					lost: [],
					specifications: [
						{
							lnode: { tagName: 'LNode', id: 'lnode-ggio1' },
							logicalNode: GGIO1,
							ied: 'Q1_P3',
							mismatches: [
								{
									kind: 'data-missing',
									data: { tagName: 'DOS', id: 'dos-ind' },
									logicalNode: GGIO2,
									dataPath: ['Ind1'],
								},
							],
							groupIds: ['LN ln-ggio2'],
						},
						{
							lnode: { tagName: 'LNode', id: 'lnode-cilo1' },
							mismatches: [
								{
									kind: 'data-missing',
									data: { tagName: 'DAS', id: 'das-st-val' },
									logicalNode: GGIO2,
									dataPath: ['Ind1', 'stVal'],
								},
							],
							groupIds: ['LN ln-ggio2'],
						},
					],
				},
			},
		'PTRC1 of the type SPEC_PTRC and PTRC2 specified on S1 PTRC1, the new PTRC type without TrMod → PTRC1 then PTRC2, each a type-data-missing on TrMod':
			{
				// PTRC1's specified type is its own lnType (no specifiedOn); PTRC2 has none, so its specified type is that
				// of the specification IED S1's PTRC1 its specified naming names; CSWI1, bound to S1's CSWI1, is not checked
				sourceXml: ptrcWithoutTrMod,
				targetXml: projectWithS1,
				expected: {
					lost: [],
					specifications: [
						{
							lnode: { tagName: 'LNode', id: 'lnode-ptrc1' },
							logicalNode: PTRC1,
							ied: 'Q1_P3',
							mismatches: [{ kind: 'type-data-missing', lnType: 'SPEC_PTRC', dataPath: ['TrMod'] }],
							groupIds: ['LN ln-ptrc1'],
						},
						{
							lnode: { tagName: 'LNode', id: 'lnode-ptrc2' },
							logicalNode: PTRC2,
							ied: 'Q1_P3',
							mismatches: [
								{
									kind: 'type-data-missing',
									lnType: 'S1_PTRC',
									specifiedOn: { tagName: 'LN', id: 's1-ptrc1' },
									dataPath: ['TrMod'],
								},
							],
							groupIds: ['LN ln-ptrc2'],
						},
					],
				},
			},
		'XCBR1 specified as class XCBR, a new file keeping the uuids whose logical node is now XSWI → one ln-class mismatch, specified XCBR and implemented XSWI':
			{
				// version 2 keeps version 1's uuids: XCBR1 is paired, its class and type changed; its type keeps Pos and ctlModel
				sourceXml: xcbr1AsXswiKeepingUuids,
				targetXml: projectMappingData,
				expected: {
					lost: [],
					specifications: [
						{
							lnode: { tagName: 'LNode', id: 'lnode-xcbr1' },
							logicalNode: XCBR1,
							ied: 'Q1_P3',
							mismatches: [{ kind: 'ln-class', specified: 'XCBR', implemented: 'XSWI' }],
							groupIds: ['LN ln-xcbr1'],
						},
					],
				},
			},
		'CILO1 on no IED, its DOS EnaOpn mapped to GGIO2 Ind1 holding the DAS stVal and mag, the new Ind1 type without stVal → data-missing for the DAS stVal only, the GGIO2 group':
			{
				// mag, missing before the update as after, is the project's; the DOS still names Ind1
				sourceXml: ggio2Ind1WithoutStVal,
				targetXml: projectCilo1DasFollowingDo,
				expected: {
					lost: [],
					specifications: [
						{
							lnode: { tagName: 'LNode', id: 'lnode-cilo1' },
							mismatches: [
								{
									kind: 'data-missing',
									data: { tagName: 'DAS', id: 'das-st-val' },
									logicalNode: GGIO2,
									dataPath: ['Ind1', 'stVal'],
								},
							],
							groupIds: ['LN ln-ggio2'],
						},
					],
				},
			},
		'CILO1 on no IED, its DOS mapped to GGIO1 Ind missing, its DAS stVal mapped on its own to GGIO2 Ind1.stVal, the new Ind1 type without stVal → data-missing for the DAS stVal, the GGIO2 group':
			{
				// the DOS and the DAS zz are missing before as after: the project's
				sourceXml: ggio2Ind1WithoutStVal,
				targetXml: projectCilo1OwnDas,
				expected: {
					lost: [],
					specifications: [
						{
							lnode: { tagName: 'LNode', id: 'lnode-cilo1' },
							mismatches: [
								{
									kind: 'data-missing',
									data: { tagName: 'DAS', id: 'das-st-val' },
									logicalNode: GGIO2,
									dataPath: ['Ind1', 'stVal'],
								},
							],
							groupIds: ['LN ln-ggio2'],
						},
					],
				},
			},
		'XCBR1 naming GGIO2 Ind1.stVal twice around its own Pos, the new file retyping XCBR without Pos and GGIO2 Ind1 without stVal → three mismatches in document order, each group once in report order':
			{
				// the GGIO2 data comes first in the LNode, the XCBR1 group first in the report
				sourceXml: xcbrWithoutPosAndGgio2Ind1WithoutStVal,
				targetXml: projectXcbr1NamingGgio2First,
				expected: {
					lost: [],
					specifications: [
						{
							lnode: { tagName: 'LNode', id: 'lnode-xcbr1' },
							logicalNode: XCBR1,
							ied: 'Q1_P3',
							mismatches: [
								{
									kind: 'data-missing',
									data: { tagName: 'DAS', id: 'das-loc-st-val' },
									logicalNode: GGIO2,
									dataPath: ['Ind1', 'stVal'],
								},
								{
									kind: 'data-missing',
									data: { tagName: 'DOS', id: 'dos-pos' },
									logicalNode: XCBR1,
									dataPath: ['Pos'],
								},
								{
									kind: 'data-missing',
									data: { tagName: 'DAS', id: 'das-blk-opn-st-val' },
									logicalNode: GGIO2,
									dataPath: ['Ind1', 'stVal'],
								},
							],
							groupIds: ['LN ln-xcbr1', 'LN ln-ggio2'],
						},
					],
				},
			},
		'the project XCBR type already without Pos, the new file retyping XCBR1 to another type also without Pos → no implementationConflicts':
			{
				// the mismatch on DOS Pos is the project's before the update and stays after: the update does not bring it
				sourceXml: xcbr1RetypedWithoutPos,
				targetXml: projectXcbrAlreadyWithoutPos,
				expected: undefined,
			},
	}

	async function act({ project, target, testCase }: SclTest.ActParams<TestCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const lifecycle = await templateBaseUpdate({
			project,
			target,
			sourceXml: testCase.sourceXml,
			targetInstance: Q1_P3,
		})
		const report = await reportOrFail(target.query.lifecycle.report(lifecycle))
		expect(conflictsWithGroupsNamed(report)).toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// Loading gives every LNode a specified naming: the one of XCBR1 is deleted before the update. With no specified class
// nothing is compared.
describe('query.lifecycle.report - an LNode without a specified naming', () => {
	type TestCase = SclTest.BaseXmlTestCase & { expected: ImplementationConflicts | undefined }

	const testCases: SclTest.TestCases<TestCase> = {
		'XCBR1 without a specified naming, the new file keeping the uuids making it XSWI → no implementationConflicts':
			{
				// the XSWI type keeps the data XCBR1 names
				sourceXml: xcbr1AsXswiKeepingUuids,
				targetXml: projectMappingData,
				expected: undefined,
			},
	}

	async function act({ project, target, testCase }: SclTest.ActParams<TestCase>): Promise<void> {
		if (!target) throw new Error('target required')
		await deleteSpecifiedNaming({
			document: target,
			lnode: { tagName: 'LNode', id: 'lnode-xcbr1' },
		})
		const lifecycle = await templateBaseUpdate({
			project,
			target,
			sourceXml: testCase.sourceXml,
			targetInstance: Q1_P3,
		})
		const report = await reportOrFail(target.query.lifecycle.report(lifecycle))
		expect(conflictsWithGroupsNamed(report)).toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

/** The report's implementation conflicts, each group id written as its primary: `<tag> <project element id>`. */
function conflictsWithGroupsNamed(report: DiffReport): ImplementationConflicts | undefined {
	const { implementationConflicts } = report
	if (!implementationConflicts) return undefined
	const groups = new Map(
		report.instances
			.flatMap((instance) => instance.groups)
			.map((group) => [
				group.id,
				`${group.primary.tagName} ${group.primary.instanceRef?.id ?? ''}`,
			]),
	)
	return {
		specifications: implementationConflicts.specifications.map((conflict) => ({
			...conflict,
			...(conflict.groupIds
				? { groupIds: conflict.groupIds.map((groupId) => groups.get(groupId) ?? groupId) }
				: {}),
		})),
		lost: implementationConflicts.lost,
	}
}

/** Deletes the `LNodeSpecNaming` of an LNode. */
async function deleteSpecifiedNaming(params: {
	document: SclTest.ActParams<SclTest.BaseXmlTestCase>['source']
	lnode: Scl.Ref<'LNode'>
}): Promise<void> {
	const { document, lnode } = params
	const privates = await document.query.getRecordsByTagName('Private')
	const namings = await document.query.getRecordsByTagName('LNodeSpecNaming')
	const privateIds = new Set(
		privates.filter((record) => record.parent?.id === lnode.id).map((record) => record.id),
	)
	const naming = namings.find((record) => privateIds.has(record.parent?.id ?? ''))
	if (!naming) throw new Error(`no specified naming on ${lnode.id}`)
	await document.transaction(async (tx) => {
		await tx.delete({ tagName: 'LNodeSpecNaming', id: naming.id })
	})
}
