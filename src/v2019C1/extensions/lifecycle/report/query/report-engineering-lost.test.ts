import ds1DroppingTheXcbr1PtrcEntryFixed from '../../update/transaction/fixtures/icd-p1-version-2-ds1-dropping-the-ptrc1-entry-data-set-fix-allowing-2-lgos.xml?raw'
import lgos1BehValueAllowing1LgosTypeWithGoCBRef from '../../update/transaction/fixtures/icd-p1-version-2-lgos1-gaining-a-beh-value-allowing-1-lgos-its-lgos-type-holding-go-cb-ref.xml?raw'
import lgos1BehValue from '../../update/transaction/fixtures/icd-p1-version-2-lgos1-gaining-a-beh-value.xml?raw'
import version1 from '../../update/transaction/fixtures/icd-p4-version-1-holding-trip1-and-trip2-unbound.xml?raw'
import droppingGcb1 from '../../update/transaction/fixtures/icd-p4-version-2-dropping-gcb1.xml?raw'
import droppingTrip1AndTrip2 from '../../update/transaction/fixtures/icd-p4-version-2-dropping-the-trip1-and-trip2-inputs.xml?raw'
import droppingTrip1Lgos1BehValue from '../../update/transaction/fixtures/icd-p4-version-2-dropping-the-trip1-input-lgos1-gaining-a-beh-value.xml?raw'
import droppingTrip1Lgos1SourceAddress from '../../update/transaction/fixtures/icd-p4-version-2-dropping-the-trip1-input-lgos1-giving-its-supervision-source-an-address.xml?raw'
import droppingTrip1Lgos1OwnSource from '../../update/transaction/fixtures/icd-p4-version-2-dropping-the-trip1-input-lgos1-setting-its-own-source.xml?raw'
import droppingTrip1Lgos1ReadOnlySource from '../../update/transaction/fixtures/icd-p4-version-2-dropping-the-trip1-input-lgos1-writing-a-read-only-source.xml?raw'
import droppingTrip1 from '../../update/transaction/fixtures/icd-p4-version-2-dropping-the-trip1-input.xml?raw'
import ds1DroppingPosEntryFixed from '../../update/transaction/fixtures/icd-p4-version-2-ds1-dropping-the-xcbr1-pos-entry-data-set-fixed.xml?raw'
import posWithoutQ from '../../update/transaction/fixtures/icd-p4-version-2-pos-without-q.xml?raw'
import projectNorthTrip1Described from '../../update/transaction/fixtures/project-north-with-q1-p4-subscribing-to-sub2-gcb1-and-sub1-subscribing-to-it-its-trip1-described-by-the-project.xml?raw'
import projectNorthSub2Fixed from '../../update/transaction/fixtures/project-north-with-q1-p4-subscribing-to-sub2-gcb1-and-sub1-subscribing-to-it-sub2-fixed.xml?raw'
import projectNorthTwoInputs from '../../update/transaction/fixtures/project-north-with-q1-p4-subscribing-to-sub2-gcb1-and-sub1-subscribing-to-it-two-inputs-on-sub2-gcb1.xml?raw'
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
import type {
	ImplementationConflicts,
	LostEngineering,
	RegistrationEnd,
	SupervisionEnd,
} from '@/v2019C1/extensions/lifecycle/layers/ied/implementation-conflicts.types'
import type { SclTest } from '@/v2019C1/test'

const Q1_P4: Scl.Ref<'IED'> = { tagName: 'IED', id: 'q1-p4' }
const BAY1_P1: Scl.Ref<'IED'> = { tagName: 'IED', id: 'bay1-p1' }
const TRIP1: Scl.Ref<'ExtRef'> = { tagName: 'ExtRef', id: 'trip1' }
const TRIP2: Scl.Ref<'ExtRef'> = { tagName: 'ExtRef', id: 'trip2' }
const DS1: Scl.Ref<'DataSet'> = { tagName: 'DataSet', id: 'q1-p4-ds1' }
/** Q1_P4 registered on SUB2's GCB1, which the commit deletes once no input of Q1_P4 names the block. */
const Q1_P4_ON_SUB2_GCB1: RegistrationEnd = {
	element: { tagName: 'IEDName', id: 'q1-p4-in-sub2-gcb1' },
	ied: 'SUB2',
	effect: 'deleted',
}
/** The value of Q1_P4's LGOS1 supervising SUB2's GCB1, which the commit clears with the subscription. */
const LGOS1_SUPERVISING_SUB2_GCB1: SupervisionEnd = {
	logicalNode: { tagName: 'LN', id: 'q1-p4-lgos1' },
	value: { tagName: 'Val', id: 'q1-p4-lgos1-val' },
}
const TRIP1_DROPPED: LostEngineering = {
	kind: 'input-dropped',
	input: TRIP1,
	groupIds: ['ExtRef trip1'],
	registrations: [Q1_P4_ON_SUB2_GCB1],
	supervisions: [LGOS1_SUPERVISING_SUB2_GCB1],
}
/** BAY1_P1's PTRC1 entry, removed by a data set the device fixes. */
const PTRC1_ENTRY_REMOVED: LostEngineering = {
	kind: 'entry-removed',
	entry: { tagName: 'FCDA', id: 'bay1-p1-fcda-ptrc1-beh' },
	dataSet: { tagName: 'DataSet', id: 'bay1-p1-ds1' },
	reason: 'data-set-fixed',
	groupIds: ['FCDA bay1-p1-fcda-ptrc1-beh'],
}

type TestCase = SclTest.BaseXmlTestCase & {
	ied: Scl.Ref<'IED'>
	/** The version of the device file the IED was placed from, given to the update. */
	baseXml?: string
	expected: ImplementationConflicts | undefined
}

async function act({ project, target, testCase }: SclTest.ActParams<TestCase>): Promise<void> {
	if (!target) throw new Error('target required')
	const lifecycle = await templateBaseUpdate({
		project,
		target,
		sourceXml: testCase.sourceXml,
		baseXml: testCase.baseXml,
		targetInstance: testCase.ied,
	})
	const report = await reportOrFail(target.query.lifecycle.report(lifecycle))
	expect(conflictsWithGroupsNamed(report)).toEqual(testCase.expected)
}

// A bound input of the updated IED that the newer file drops goes with its binding: the report lists it with what the
// commit's bookkeeping then does on the control block it named, the registration of the IED and the value of the
// logical node supervising the block. A group is named here by its primary, `<tag> <project element id>`, and the
// decision it waits for.
describe('query.lifecycle.report - the bound inputs an IED update drops', () => {
	const testCases: SclTest.TestCases<TestCase> = {
		'Trip1 bound to SUB2 GCB1 and dropped by the newer file → one input-dropped with its group, the registration of Q1_P4 in SUB2 GCB1 deleted and the LGOS1 supervision value':
			{
				// the newer file's Inputs hold Trip2 and Spare1, no longer Trip1
				sourceXml: droppingTrip1,
				targetXml: projectNorth,
				ied: Q1_P4,
				expected: { specifications: [], lost: [TRIP1_DROPPED] },
			},
		'Trip1 dropped while the newer file sets a supervision source the project s settable value overrides → the same listing, the supervision value included':
			{
				// the project keeps its own value (a kept text change, nothing written there), so the commit clears it
				sourceXml: droppingTrip1Lgos1OwnSource,
				targetXml: projectNorth,
				ied: Q1_P4,
				expected: { specifications: [], lost: [TRIP1_DROPPED] },
			},
		'Trip2 still bound to SUB2 GCB1 when Trip1 is dropped → the dropped input lists no registration and no supervision value':
			{
				// the newer file's Inputs hold Trip2 and Spare1, no longer Trip1
				sourceXml: droppingTrip1,
				targetXml: projectNorthTwoInputs,
				ied: Q1_P4,
				expected: {
					specifications: [],
					lost: [{ ...TRIP1_DROPPED, registrations: [], supervisions: [] }],
				},
			},
		'SUB2 holding the fix engineering right → the registration listed left as it is for the fixed engineering right, the LGOS1 value still listed':
			{
				// Q1_P4, the subscriber, is not fixed: its value is cleared
				sourceXml: droppingTrip1,
				targetXml: projectNorthSub2Fixed,
				ied: Q1_P4,
				expected: {
					specifications: [],
					lost: [
						{
							...TRIP1_DROPPED,
							registrations: [
								{
									element: Q1_P4_ON_SUB2_GCB1.element,
									ied: 'SUB2',
									leftAsIs: 'eng-right-fix',
								},
							],
						},
					],
				},
			},
		'Trip1 dropped while the newer file writes a read-only supervision source on LGOS1 → the registration listed, no supervision value: the update writes that value':
			{
				// valKind RO on the instance makes the value the device's: the apply writes the newer file's over it
				sourceXml: droppingTrip1Lgos1ReadOnlySource,
				targetXml: projectNorth,
				ied: Q1_P4,
				expected: { specifications: [], lost: [{ ...TRIP1_DROPPED, supervisions: [] }] },
			},
		'Trip1 dropped while the newer file only gives LGOS1 a behaviour value → the registration and the LGOS1 supervision value listed, that value not written':
			{
				// the Beh value is an element of its own the apply adds: the setSrcRef value is not written
				sourceXml: droppingTrip1Lgos1BehValue,
				targetXml: projectNorth,
				ied: Q1_P4,
				expected: { specifications: [], lost: [TRIP1_DROPPED] },
			},
		'Trip1 dropped while the newer file gives the setSrcRef of LGOS1 a short address and no value → the registration and the LGOS1 supervision value listed, that value not written':
			{
				// the apply writes the setSrcRef holding the value (its sAddr), not the value itself
				sourceXml: droppingTrip1Lgos1SourceAddress,
				targetXml: projectNorth,
				ied: Q1_P4,
				expected: { specifications: [], lost: [TRIP1_DROPPED] },
			},
	}

	runSclTestCases.withoutExport({ testCases, act })
})

describe('query.lifecycle.report - which dropped inputs are listed, and their groups', () => {
	const testCases: SclTest.TestCases<TestCase> = {
		'Trip1 bound and Trip2 unbound, both dropped while Spare1 stays → exactly the one input-dropped of Trip1':
			{
				// an unbound input is the device's alone; Spare1 keeps Inputs, so Trip1 is a group of its own
				sourceXml: droppingTrip1AndTrip2,
				targetXml: projectNorth,
				ied: Q1_P4,
				expected: { specifications: [], lost: [TRIP1_DROPPED] },
			},
		'the update given the file version the IED was placed from, the project having changed Trip1 s description → the input listed with its removed-but-changed group':
			{
				// the newer file's Inputs hold Trip2 and Spare1, no longer Trip1
				sourceXml: droppingTrip1,
				baseXml: version1,
				targetXml: projectNorthTrip1Described,
				ied: Q1_P4,
				expected: {
					specifications: [],
					lost: [{ ...TRIP1_DROPPED, groupIds: ['ExtRef trip1 removed-but-changed'] }],
				},
			},
		'Trip1 and Trip2 both bound to SUB2 GCB1 and dropped in two groups → one registration and one value carried by both entries, each naming both groups':
			{
				// the subscription ends once both inputs go: each entry holds once both groups are accepted
				sourceXml: droppingTrip1AndTrip2,
				targetXml: projectNorthTwoInputs,
				ied: Q1_P4,
				expected: {
					specifications: [],
					lost: [
						{ ...TRIP1_DROPPED, groupIds: ['ExtRef trip1', 'ExtRef trip2'] },
						{ ...TRIP1_DROPPED, input: TRIP2, groupIds: ['ExtRef trip1', 'ExtRef trip2'] },
					],
				},
			},
	}

	runSclTestCases.withoutExport({ testCases, act })
})

describe('query.lifecycle.report - the data set entries and supervisions an IED update removes', () => {
	const testCases: SclTest.TestCases<TestCase> = {
		'a project entry naming the XCBR1 Pos quality in a modifiable data set, the newer type without that quality → one entry-removed, reason names-deleted-data, with its group':
			{
				// the Pos.stVal entry stays, so SUB1 keeps its subscription
				sourceXml: posWithoutQ,
				targetXml: projectNorth,
				ied: Q1_P4,
				expected: {
					specifications: [],
					lost: [
						{
							kind: 'entry-removed',
							entry: { tagName: 'FCDA', id: 'fcda-pos-q' },
							dataSet: DS1,
							reason: 'names-deleted-data',
							groupIds: ['FCDA fcda-pos-q names-deleted-data'],
						},
					],
				},
			},
		'a data set the device fixes dropping the PTRC1 entry → one entry-removed, reason data-set-fixed, with its forced group':
			{
				// maxGo 2 leaves room for the project's own LGOS2
				sourceXml: ds1DroppingTheXcbr1PtrcEntryFixed,
				targetXml: projectWest,
				ied: BAY1_P1,
				expected: { specifications: [], lost: [PTRC1_ENTRY_REMOVED] },
			},
		'the project s own LGOS2 supervising gcb1, the device now allowing one GOOSE supervision → the fixed data set s entry removal then supervision-removed, reason supervision-over-max, supervised naming gcb1':
			{
				// both files hold the LGOS type with GoCBRef, so LGOS2 is of the file's type; no Services element fixes DS1
				sourceXml: lgos1BehValueAllowing1LgosTypeWithGoCBRef,
				targetXml: projectWestLgos2SupervisingGcb1,
				ied: BAY1_P1,
				expected: {
					specifications: [],
					lost: [
						PTRC1_ENTRY_REMOVED,
						{
							kind: 'supervision-removed',
							logicalNode: { tagName: 'LN', id: 'bay1-p1-lgos2' },
							reason: 'supervision-over-max',
							supervised: 'LD0/LLN0.gcb1',
							groupIds: ['LN bay1-p1-lgos2'],
						},
					],
				},
			},
		'the project s own LGOS2 without a supervision source, the device declaring no supervision limits → the fixed data set s entry removal then supervision-removed, reason supervision-not-admitted, no supervised value':
			{
				// the device declares no supervision limits, so no supervision of the project's own is admitted
				sourceXml: lgos1BehValue,
				targetXml: projectWest,
				ied: BAY1_P1,
				expected: {
					specifications: [],
					lost: [
						PTRC1_ENTRY_REMOVED,
						{
							kind: 'supervision-removed',
							logicalNode: { tagName: 'LN', id: 'bay1-p1-lgos2' },
							reason: 'supervision-not-admitted',
							groupIds: ['LN bay1-p1-lgos2'],
						},
					],
				},
			},
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// An input of another IED whose subscription to the updated IED ends is an other-IED impact already: the report
// restates it with the bookkeeping the commit does on the updated IED's control block and in the subscriber. A group
// waiting for a decision is named with its reason.
describe('query.lifecycle.report - the subscriptions of other IEDs an IED update ends', () => {
	const sub1Supervision: SupervisionEnd = {
		logicalNode: { tagName: 'LN', id: 'sub1-lgos1' },
		value: { tagName: 'Val', id: 'sub1-lgos1-val' },
	}
	const testCases: SclTest.TestCases<TestCase> = {
		'a fixed data set losing the XCBR1 Pos entry SUB1 subscribes to → subscription-lost for SUB1 s input with the registration of SUB1 in GCB1 deleted and SUB1 s supervision value, then both entries removed as fixed':
			{
				// the device fixes its data sets and its DS1 no longer holds the XCBR1 Pos entry SUB1 subscribes to
				sourceXml: ds1DroppingPosEntryFixed,
				targetXml: projectNorth,
				ied: Q1_P4,
				expected: {
					specifications: [],
					lost: [
						{
							kind: 'subscription-lost',
							input: { tagName: 'ExtRef', id: 'sub1-in1' },
							ied: 'SUB1',
							effect: 'cleared',
							groupIds: ['FCDA fcda-pos-st-val changes-another-ied'],
							registrations: [
								{
									element: { tagName: 'IEDName', id: 'sub1-in-q1-p4-gcb1' },
									ied: 'Q1_P4',
									effect: 'deleted',
								},
							],
							supervisions: [sub1Supervision],
						},
						{
							kind: 'entry-removed',
							entry: { tagName: 'FCDA', id: 'fcda-pos-st-val' },
							dataSet: DS1,
							reason: 'data-set-fixed',
							groupIds: ['FCDA fcda-pos-st-val changes-another-ied'],
						},
						{
							kind: 'entry-removed',
							entry: { tagName: 'FCDA', id: 'fcda-pos-q' },
							dataSet: DS1,
							reason: 'data-set-fixed',
							groupIds: ['FCDA fcda-pos-q'],
						},
					],
				},
			},
		'the newer file dropping GCB1 → subscription-lost for SUB1 s input with no registration, none planned for a control block that ends, and SUB1 s supervision value':
			{
				// the registration of SUB1 goes with GCB1 itself
				sourceXml: droppingGcb1,
				targetXml: projectNorth,
				ied: Q1_P4,
				expected: {
					specifications: [],
					lost: [
						{
							kind: 'subscription-lost',
							input: { tagName: 'ExtRef', id: 'sub1-in1' },
							ied: 'SUB1',
							effect: 'cleared',
							groupIds: ['GSEControl q1-p4-gcb1 changes-another-ied'],
							registrations: [],
							supervisions: [sub1Supervision],
						},
					],
				},
			},
	}

	runSclTestCases.withoutExport({ testCases, act })
})

/**
 * The report's implementation conflicts, each group id written as its primary, `<tag> <project element id>`, and the
 * decision it waits for when it waits for one.
 */
function conflictsWithGroupsNamed(report: DiffReport): ImplementationConflicts | undefined {
	const { implementationConflicts } = report
	if (!implementationConflicts) return undefined
	const groups = new Map(
		report.instances
			.flatMap((instance) => instance.groups)
			.map((group) => [
				group.id,
				[group.primary.tagName, group.primary.instanceRef?.id ?? '', group.requiresDecision ?? '']
					.filter(Boolean)
					.join(' '),
			]),
	)
	function named(groupIds: readonly string[]): string[] {
		return groupIds.map((groupId) => groups.get(groupId) ?? groupId)
	}
	return {
		specifications: implementationConflicts.specifications,
		lost: implementationConflicts.lost.map((lost) => ({ ...lost, groupIds: named(lost.groupIds) })),
	}
}
