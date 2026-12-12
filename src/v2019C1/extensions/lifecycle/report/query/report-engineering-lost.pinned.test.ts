import ds1DroppingThePtrc1EntryFixed from '../../update/transaction/fixtures/icd-p1-version-2-ds1-dropping-the-ptrc1-entry-data-set-fix-allowing-2-lgos.xml?raw'
import lgos1BehValueAllowing1LgosTypeWithGoCBRef from '../../update/transaction/fixtures/icd-p1-version-2-lgos1-gaining-a-beh-value-allowing-1-lgos-its-lgos-type-holding-go-cb-ref.xml?raw'
import lgos1BehValue from '../../update/transaction/fixtures/icd-p1-version-2-lgos1-gaining-a-beh-value.xml?raw'
import xcbrRenamedSameContent from '../../update/transaction/fixtures/icd-p3-version-2-xcbr-type-renamed-same-content.xml?raw'
import ds1DroppingPosEntryFixed from '../../update/transaction/fixtures/icd-p4-version-2-ds1-dropping-the-xcbr1-pos-entry-data-set-fixed.xml?raw'
import posWithoutQ from '../../update/transaction/fixtures/icd-p4-version-2-pos-without-q.xml?raw'
import projectMappingData from '../../update/transaction/fixtures/project-north-with-q1-p3-from-version-1-its-lnodes-mapping-data-and-sub1.xml?raw'
import projectNorth from '../../update/transaction/fixtures/project-north-with-q1-p4-subscribing-to-sub2-gcb1-and-sub1-subscribing-to-it.xml?raw'
import projectWestLgos2SupervisingGcb1 from '../../update/transaction/fixtures/project-west-with-bay1-p1-ds1-holding-the-xcbr1-and-ptrc1-entries-its-own-lgos2-supervising-gcb1.xml?raw'
import projectWest from '../../update/transaction/fixtures/project-west-with-bay1-p1-ds1-holding-the-xcbr1-and-ptrc1-entries.xml?raw'

import { describe, expect } from 'vitest'

import {
	reportOrFail,
	templateBaseUpdate,
} from '@/v2019C1/extensions/lifecycle/update/transaction/ied-template-base-test-steps'
import { runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { DiffReport } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'

const Q1_P3: Scl.Ref<'IED'> = { tagName: 'IED', id: 'q1-p3' }
const Q1_P4: Scl.Ref<'IED'> = { tagName: 'IED', id: 'q1-p4' }
const BAY1_P1: Scl.Ref<'IED'> = { tagName: 'IED', id: 'bay1-p1' }

type TestCase = SclTest.BaseXmlTestCase & { ied: Scl.Ref<'IED'> }

// An update that retypes no logical node and ends nothing carries no implementation conflicts.
describe('query.lifecycle.report - an IED update ending nothing', () => {
	type ConflictsCase = TestCase & { expected: DiffReport['implementationConflicts'] }

	const testCases: SclTest.TestCases<ConflictsCase> = {
		'the XCBR type renamed with the same content, nothing removed → no implementationConflicts': {
			// the newer file renames the XCBR type, its content the same: nothing of the project is removed
			sourceXml: xcbrRenamedSameContent,
			targetXml: projectMappingData,
			ied: Q1_P3,
			expected: undefined,
		},
	}

	async function act({
		project,
		target,
		testCase,
	}: SclTest.ActParams<ConflictsCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const lifecycle = await templateBaseUpdate({
			project,
			target,
			sourceXml: testCase.sourceXml,
			targetInstance: testCase.ied,
		})
		const report = await reportOrFail(target.query.lifecycle.report(lifecycle))
		expect(report.implementationConflicts).toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// What the listing of what an update loses restates, the report already decides: a project entry naming deleted data
// waits for a decision of its own, an entry of a data set the device fixes and a supervision logical node the device
// refuses are forced removals, and an input of another IED whose entry goes is an other-IED impact. Each group is
// `<change> <tag> <project element id>`, then its reason, the decision it waits for and `forced` when it has them; each
// impact `<IED> <tag> <id> <effect> by <primary of its group>`.
describe('query.lifecycle.report - the decisions an IED update already takes on what it loses', () => {
	type DecisionsCase = TestCase & { expected: { groups: string[]; impacts: string[] } }

	const testCases: SclTest.TestCases<DecisionsCase> = {
		'a project entry naming the XCBR1 Pos quality, the newer type without it → a group of its own waiting for names-deleted-data':
			{
				// the newer XCBR1 Pos type holds no q: the project's DS1 entry naming it names deleted data
				sourceXml: posWithoutQ,
				targetXml: projectNorth,
				ied: Q1_P4,
				expected: {
					groups: ['target-only FCDA fcda-pos-q data-set-modifiable names-deleted-data'],
					impacts: [],
				},
			},
		'a data set the device fixes dropping the PTRC1 entry → a forced removal, data-set-fixed': {
			// the device fixes its data sets and its DS1 no longer holds the PTRC1 entry
			sourceXml: ds1DroppingThePtrc1EntryFixed,
			targetXml: projectWest,
			ied: BAY1_P1,
			expected: {
				groups: ['removed FCDA bay1-p1-fcda-ptrc1-beh data-set-fixed forced'],
				impacts: [],
			},
		},
		'the project s own LGOS2 supervising gcb1, the device allowing one GOOSE supervision → a forced removal, supervision-over-max':
			{
				// the device allows one GOOSE supervision and its LGOS type holds GoCBRef: its LGOS1 takes the one allowed
				sourceXml: lgos1BehValueAllowing1LgosTypeWithGoCBRef,
				targetXml: projectWestLgos2SupervisingGcb1,
				ied: BAY1_P1,
				expected: {
					groups: [
						'removed FCDA bay1-p1-fcda-ptrc1-beh data-set-fixed forced',
						'removed LN bay1-p1-lgos2 supervision-over-max forced',
					],
					impacts: [],
				},
			},
		'the project s own LGOS2, the device declaring no supervision limits → a forced removal, supervision-not-admitted':
			{
				// the device declares no supervision limits, so no supervision of the project's own is admitted
				sourceXml: lgos1BehValue,
				targetXml: projectWest,
				ied: BAY1_P1,
				expected: {
					groups: [
						'removed FCDA bay1-p1-fcda-ptrc1-beh data-set-fixed forced',
						'removed LN bay1-p1-lgos2 supervision-not-admitted forced',
					],
					impacts: [],
				},
			},
		'a fixed data set losing the XCBR1 Pos entry SUB1 subscribes to → both entries forced removals, SUB1 s input an other-IED impact of the Pos entry s group':
			{
				// the device fixes its data sets and its DS1 no longer holds the XCBR1 Pos entry SUB1 subscribes to
				sourceXml: ds1DroppingPosEntryFixed,
				targetXml: projectNorth,
				ied: Q1_P4,
				expected: {
					groups: [
						'removed FCDA fcda-pos-st-val data-set-fixed changes-another-ied forced',
						'removed FCDA fcda-pos-q data-set-fixed forced',
					],
					impacts: ['SUB1 ExtRef sub1-in1 cleared by FCDA fcda-pos-st-val'],
				},
			},
	}

	async function act({
		project,
		target,
		testCase,
	}: SclTest.ActParams<DecisionsCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const lifecycle = await templateBaseUpdate({
			project,
			target,
			sourceXml: testCase.sourceXml,
			targetInstance: testCase.ied,
		})
		const report = await reportOrFail(target.query.lifecycle.report(lifecycle))
		expect(decisionsOf(report)).toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

/** The groups removing an element, waiting for a decision or forced, and the other-IED impacts, as lines. */
function decisionsOf(report: DiffReport): { groups: string[]; impacts: string[] } {
	const groups = report.instances.flatMap((instance) => instance.groups)
	const primaries = new Map(
		groups.map((group) => [
			group.id,
			`${group.primary.tagName} ${group.primary.instanceRef?.id ?? ''}`,
		]),
	)
	return {
		groups: groups
			.filter((group) => group.primary.change === 'removed' || group.requiresDecision !== undefined)
			.map((group) =>
				[
					group.primary.change,
					primaries.get(group.id),
					group.primary.reason,
					group.requiresDecision,
					group.forced ? 'forced' : undefined,
				]
					.filter(Boolean)
					.join(' '),
			),
		impacts: (report.otherIedImpacts ?? []).map(
			(impact) =>
				`${impact.ied} ${impact.element.tagName} ${impact.element.id} ${impact.effect} by ${primaries.get(impact.groupId) ?? impact.groupId}`,
		),
	}
}
