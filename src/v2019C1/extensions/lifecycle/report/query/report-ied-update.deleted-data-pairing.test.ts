import icdGainingLgos2DroppingPtrc from '../../update/transaction/fixtures/icd-p1-version-2-gaining-ptoc-ggio-and-lgos-2-dropping-ptrc-allowing-3-lgos.xml?raw'
import projectWest from '../../update/transaction/fixtures/project-west-with-bay1-p1-ds1-holding-the-xcbr1-and-ptrc1-entries.xml?raw'
import droppingTrip1WithoutUuids from './fixtures/deleted-data-pairing/icd-p4-version-2-dropping-trip1-without-uuids.xml?raw'
import droppingTrip1 from './fixtures/deleted-data-pairing/icd-p4-version-2-dropping-trip1.xml?raw'
import posWithoutQDataSetsFixed from './fixtures/deleted-data-pairing/icd-p4-version-2-pos-without-q-data-sets-fixed.xml?raw'
import posWithoutQWithoutUuids from './fixtures/deleted-data-pairing/icd-p4-version-2-pos-without-q-without-uuids.xml?raw'
import posWithoutQ from './fixtures/deleted-data-pairing/icd-p4-version-2-pos-without-q.xml?raw'
import withoutXcbr1WithoutUuids from './fixtures/deleted-data-pairing/icd-p4-version-2-without-xcbr1-without-uuids.xml?raw'
import withoutXcbr1 from './fixtures/deleted-data-pairing/icd-p4-version-2-without-xcbr1.xml?raw'
import projectNorth from './fixtures/deleted-data-pairing/project-north-with-q1-p4-and-sub1-subscribing-to-its-xcbr1-pos.xml?raw'

import { describe, expect } from 'vitest'

import {
	atSuggestedAction,
	reportOrFail,
	templateBaseUpdate,
} from '@/v2019C1/extensions/lifecycle/update/transaction/ied-template-base-test-steps'
import { runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type {
	DecisionGroup,
	DecisionMap,
	DiffReport,
} from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { TemplateBaseUpdateParams } from '@/v2019C1/extensions/lifecycle/update/transaction/ied-template-base-test-steps.types'
import type { SclTest } from '@/v2019C1/test'

/** The update of Q1_P4 from a newer version of its file: the project, the document and that file. */
type UpdateParams = Pick<TemplateBaseUpdateParams, 'project' | 'target' | 'sourceXml'>

const Q1_P4: Scl.Ref<'IED'> = { tagName: 'IED', id: 'q1-p4' }
const BAY1_P1: Scl.Ref<'IED'> = { tagName: 'IED', id: 'bay1-p1' }
/** The tags of the groups these cases read: the logical nodes, the data set entries and the inputs. */
const READ_TAGS = new Set(['LN', 'FCDA', 'ExtRef'])

/** The groups of the newer file dropping Trip1, with or without its uuids. */
const TRIP1_DROPPED = ['target-only FCDA:fcda-pos-q skip', 'removed ExtRef:trip1 accept']
/** The groups of the newer file whose XCBR1 Pos type loses q, with or without its uuids. */
const POS_LOSING_Q = [
	'target-only FCDA:fcda-pos-q skip requires names-deleted-data',
	'modified LN:q1-p4-xcbr1 accept needs FCDA:fcda-pos-q',
]
/** The groups of the newer file dropping XCBR1 (and Trip1), with or without its uuids. */
const XCBR1_DROPPED = [
	'target-only FCDA:fcda-pos-st-val skip requires names-deleted-data',
	'target-only FCDA:fcda-pos-q skip requires names-deleted-data',
	'removed ExtRef:trip1 accept',
	'removed LN:q1-p4-xcbr1 skip requires changes-another-ied needs FCDA:fcda-pos-q, FCDA:fcda-pos-st-val, ExtRef:sub1-in1',
	'modified ExtRef:sub1-in1 skip requires names-deleted-data',
]
/** SUB1's input cleared by the removal of XCBR1, and by that of its Pos.stVal entry GCB1 sends. */
const SUB1_IN1_CLEARED = [
	'SUB1 sub1-in1 cleared by LN:q1-p4-xcbr1',
	'SUB1 sub1-in1 cleared by FCDA:fcda-pos-st-val',
]

type GroupsCase = SclTest.BaseXmlTestCase & {
	/** The groups on a logical node, an entry or an input: `<change> <tag>:<id> <action>[ forced][ requires <reason>][ needs <tag>:<id>, ...]`. */
	groups: string[]
	/** What the report lists accepting would change in another IED: `<IED> <id> <effect> by <tag>:<id>`. */
	impacts: string[]
}

// Q1_P4 was placed from version 1 of its file; SUB1 subscribes to its XCBR1 Pos.stVal through GCB1. A newer file whose
// uuids the project does not know pairs with Q1_P4 by key: what it keeps is not deleted data, so it reports as the same
// file keeping its uuids. A data set entry the device's fixed data set removes that also names deleted data is one group.
describe('query.lifecycle.report - an IED update, the references to the data it deletes', () => {
	const testCases: SclTest.TestCases<GroupsCase> = {
		'the newer file keeping its uuids and dropping Trip1 → Trip1 removed, no group for SUB1 s input and nothing changed in SUB1':
			{
				// the newer file keeps the uuids of version 1; its Inputs hold Trip2 and Spare1, no longer Trip1
				sourceXml: droppingTrip1,
				targetXml: projectNorth,
				groups: TRIP1_DROPPED,
				impacts: [],
			},
		'the newer file without uuids dropping Trip1 → the groups of the file keeping its uuids, nothing changed in SUB1':
			{
				// the same file as the one dropping Trip1, every uuid stripped: its elements pair with Q1_P4's by key
				sourceXml: droppingTrip1WithoutUuids,
				targetXml: projectNorth,
				groups: TRIP1_DROPPED,
				impacts: [],
			},
		'the newer file keeping its uuids, its XCBR1 Pos type without q → the Pos.q entry waits, the XCBR1 type change needs it':
			{
				// the newer file keeps the uuids of version 1; its P4_DPC holds stVal only, the project's Pos.q entry naming q
				sourceXml: posWithoutQ,
				targetXml: projectNorth,
				groups: POS_LOSING_Q,
				impacts: [],
			},
		'the newer file without uuids, its XCBR1 Pos type without q → the Pos.q entry waits, the XCBR1 type change needs it, nothing changed in SUB1':
			{
				// the same file as the one whose P4_DPC holds no q, every uuid stripped
				sourceXml: posWithoutQWithoutUuids,
				targetXml: projectNorth,
				groups: POS_LOSING_Q,
				impacts: [],
			},
		'the newer file keeping its uuids and dropping XCBR1 → both entries naming XCBR1 and SUB1 s input wait, the input cleared by the removal':
			{
				// the newer file keeps the uuids of version 1; it holds no XCBR1, no DS1 entry naming it and none of its types
				sourceXml: withoutXcbr1,
				targetXml: projectNorth,
				groups: XCBR1_DROPPED,
				impacts: SUB1_IN1_CLEARED,
			},
		'the newer file without uuids dropping XCBR1 → both entries naming XCBR1 and SUB1 s input wait, as with uuids':
			{
				// the same file as the one dropping XCBR1, every uuid stripped
				sourceXml: withoutXcbr1WithoutUuids,
				targetXml: projectNorth,
				groups: XCBR1_DROPPED,
				impacts: SUB1_IN1_CLEARED,
			},
		'DS1 fixed by the device, its XCBR1 Pos type without q → one forced removal of the Pos.q entry, the type change needing it':
			{
				// the newer file keeps the uuids of version 1; its P4_DPC holds no q and the device fixes its data sets
				sourceXml: posWithoutQDataSetsFixed,
				targetXml: projectNorth,
				groups: [
					'removed FCDA:fcda-pos-q accept forced',
					'modified LN:q1-p4-xcbr1 accept needs FCDA:fcda-pos-q',
				],
				impacts: [],
			},
	}

	async function act({ project, target, testCase }: SclTest.ActParams<GroupsCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const report = await reportOf({ project, target, sourceXml: testCase.sourceXml })
		const groups = report.instances.flatMap((instance) => instance.groups)
		const ids = groups.map((group) => group.id)
		expect(ids.filter((id, index) => ids.indexOf(id) !== index)).toEqual([])
		expect(groupLines({ groups })).toEqual(testCase.groups)
		const named = new Map(groups.map((group) => [group.id, elementOf(group)]))
		expect(
			(report.otherIedImpacts ?? []).map(
				({ ied, element, effect, groupId }) =>
					`${ied} ${element.id} ${effect} by ${named.get(groupId)}`,
			),
		).toEqual(testCase.impacts)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

type RemovalCase = SclTest.BaseXmlTestCase & {
	/** The groups removing a logical node or on an entry: `<change> <tag> <action>[ requires <reason>][ needs <n>]`. */
	groups: string[]
}

// BAY1_P1 was placed from version 1 of its file, its DS1 holding an entry of PTRC1 the project keeps as its own. A newer
// file without uuids pairs with BAY1_P1 by key: the PTRC1 it drops is deleted data, so that entry waits.
describe('query.lifecycle.report - an IED update without uuids dropping a logical node an entry names', () => {
	const testCases: SclTest.TestCases<RemovalCase> = {
		'the newer file without uuids dropping PTRC1 → the entry naming PTRC1 waits, the PTRC1 removal needs it':
			{
				// no uuid anywhere: PTRC1 dropped, LGOS2, PTOC1 and GGIO1 gained, DS1 holding the XCBR1 entry only
				sourceXml: icdGainingLgos2DroppingPtrc,
				targetXml: projectWest,
				groups: ['target-only FCDA skip requires names-deleted-data', 'removed LN accept needs 1'],
			},
	}

	async function act({ project, target, testCase }: SclTest.ActParams<RemovalCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const lifecycle = await templateBaseUpdate({
			project,
			target,
			sourceXml: testCase.sourceXml,
			targetInstance: BAY1_P1,
		})
		const report = await reportOrFail(target.query.lifecycle.report(lifecycle))
		const groups = report.instances
			.flatMap((instance) => instance.groups)
			.filter(
				(group) =>
					group.primary.tagName === 'FCDA' ||
					(group.primary.tagName === 'LN' && group.change === 'removed'),
			)
		expect(
			groups.map((group) => {
				const requires = group.requiresDecision ? ` requires ${group.requiresDecision}` : ''
				const needs = group.dependsOn.length ? ` needs ${group.dependsOn.length}` : ''
				return `${group.change} ${group.primary.tagName} ${group.suggestedAction}${requires}${needs}`
			}),
		).toEqual(testCase.groups)
		const entry = groups.find((group) => group.primary.tagName === 'FCDA')
		const removal = groups.find((group) => group.primary.tagName === 'LN')
		expect(removal?.dependsOn).toEqual([entry?.id])
	}

	runSclTestCases.withoutExport({ testCases, act })
})

type ApplyCase = SclTest.BaseXmlTestCase & { decide: (report: DiffReport) => DecisionMap }

// Applied, a newer file without uuids leaves SUB1's input naming data it keeps as it is, and the entry a fixed data set
// drops goes.
describe('tx.lifecycle.apply - an IED update, the references to the data it deletes', () => {
	const testCases: SclTest.TestCases<ApplyCase> = {
		'the newer file keeping its uuids and dropping Trip1, every group accepted → SUB1 s input keeps its source':
			{
				// the newer file keeps the uuids of version 1; its Inputs hold Trip2 and Spare1, no longer Trip1
				sourceXml: droppingTrip1,
				targetXml: projectNorth,
				decide: acceptingAll,
				expectedQueries: [SUB1_IN1_BOUND],
				unexpectedQueries: ['//default:ExtRef[@intAddr="Trip1"]'],
			},
		'the newer file without uuids dropping Trip1, every group accepted → SUB1 s input keeps its source':
			{
				// the same file as the one dropping Trip1, every uuid stripped: its elements pair with Q1_P4's by key
				sourceXml: droppingTrip1WithoutUuids,
				targetXml: projectNorth,
				decide: acceptingAll,
				expectedQueries: [SUB1_IN1_BOUND],
				unexpectedQueries: ['//default:ExtRef[@intAddr="Trip1"]'],
			},
		'DS1 fixed by the device, its XCBR1 Pos type without q, every group at its suggested action → the Pos.q entry gone':
			{
				// the newer file keeps the uuids of version 1; its P4_DPC holds no q and the device fixes its data sets
				sourceXml: posWithoutQDataSetsFixed,
				targetXml: projectNorth,
				decide: atSuggestedAction,
				expectedQueries: [SUB1_IN1_BOUND],
				unexpectedQueries: ['//default:FCDA[@doName="Pos"][@daName="q"]'],
			},
	}

	async function act({
		project,
		target,
		testCase,
	}: SclTest.ActParams<ApplyCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		const lifecycle = await updateOf({ project, target, sourceXml: testCase.sourceXml })
		const report = await reportOrFail(target.query.lifecycle.report(lifecycle))
		const decisions = testCase.decide(report)
		const refused = await target
			.transaction(async function applyUpdate(tx) {
				await tx.lifecycle.apply({ ...lifecycle, report, resolution: { decisions } })
			})
			.then(
				() => undefined,
				(error: unknown) => String(error),
			)
		expect(refused).toBeUndefined()
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

/** SUB1's input In1 still bound to Q1_P4's XCBR1 Pos.stVal through GCB1. */
const SUB1_IN1_BOUND =
	'//default:IED[@name="SUB1"]//default:ExtRef[@intAddr="In1"][@iedName="Q1_P4"][@lnClass="XCBR"][@doName="Pos"][@lnUuid="d4000000-0000-4000-8000-00000000000a"][@srcCBName="GCB1"][@srcCBUuid="d4000000-0000-4000-8000-000000000006"]'

/** Every group accepted. */
function acceptingAll(report: DiffReport): DecisionMap {
	return new Map(
		report.instances.flatMap((instance) => instance.groups).map((group) => [group.id, 'accept']),
	)
}

/** The update of Q1_P4 from a newer version of its file. */
function updateOf(params: UpdateParams) {
	return templateBaseUpdate({ ...params, targetInstance: Q1_P4 })
}

/** The report of the update of Q1_P4, or the case fails on its refusal. */
async function reportOf(params: UpdateParams): Promise<DiffReport> {
	const lifecycle = await updateOf(params)
	return reportOrFail(params.target.query.lifecycle.report(lifecycle))
}

/** The element a group's primary is, `<tag>:<id>`. */
function elementOf(group: DecisionGroup): string {
	return `${group.primary.tagName}:${group.primary.instanceRef?.id ?? ''}`
}

/** The groups on a logical node, an entry or an input, each as a line. */
function groupLines(params: { groups: readonly DecisionGroup[] }): string[] {
	const named = new Map(params.groups.map((group) => [group.id, elementOf(group)]))
	return params.groups
		.filter((group) => READ_TAGS.has(group.primary.tagName))
		.map((group) => {
			const forced = group.forced ? ' forced' : ''
			const requires = group.requiresDecision ? ` requires ${group.requiresDecision}` : ''
			const needs = group.dependsOn.length
				? ` needs ${group.dependsOn.map((id) => named.get(id)).join(', ')}`
				: ''
			return `${group.change} ${elementOf(group)} ${group.suggestedAction}${forced}${requires}${needs}`
		})
}
