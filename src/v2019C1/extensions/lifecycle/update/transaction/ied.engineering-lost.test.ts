import droppingGcb1 from './fixtures/icd-p4-version-2-dropping-gcb1.xml?raw'
import droppingTrip1AndTrip2 from './fixtures/icd-p4-version-2-dropping-the-trip1-and-trip2-inputs.xml?raw'
import droppingTrip1Lgos1BehValue from './fixtures/icd-p4-version-2-dropping-the-trip1-input-lgos1-gaining-a-beh-value.xml?raw'
import droppingTrip1Lgos1SourceAddress from './fixtures/icd-p4-version-2-dropping-the-trip1-input-lgos1-giving-its-supervision-source-an-address.xml?raw'
import droppingTrip1Lgos1OwnSource from './fixtures/icd-p4-version-2-dropping-the-trip1-input-lgos1-setting-its-own-source.xml?raw'
import droppingTrip1Lgos1ReadOnlySource from './fixtures/icd-p4-version-2-dropping-the-trip1-input-lgos1-writing-a-read-only-source.xml?raw'
import droppingTrip1 from './fixtures/icd-p4-version-2-dropping-the-trip1-input.xml?raw'
import ds1DroppingPosEntryFixed from './fixtures/icd-p4-version-2-ds1-dropping-the-xcbr1-pos-entry-data-set-fixed.xml?raw'
import projectNorthSub2Fixed from './fixtures/project-north-with-q1-p4-subscribing-to-sub2-gcb1-and-sub1-subscribing-to-it-sub2-fixed.xml?raw'
import projectNorthTwoInputs from './fixtures/project-north-with-q1-p4-subscribing-to-sub2-gcb1-and-sub1-subscribing-to-it-two-inputs-on-sub2-gcb1.xml?raw'
import projectNorth from './fixtures/project-north-with-q1-p4-subscribing-to-sub2-gcb1-and-sub1-subscribing-to-it.xml?raw'
import { reportOrFail, templateBaseUpdate } from './ied-template-base-test-steps'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { Config, Scl } from '@/v2019C1/config'
import type {
	DecisionMap,
	DiffReport,
	GroupDecision,
} from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'
import type * as Core from '@dialecte/core'

const Q1_P4: Scl.Ref<'IED'> = { tagName: 'IED', id: 'q1-p4' }

/** The registrations and supervision values of the project an ended subscription can leave unused. */
const BOOKKEPT: readonly Scl.Ref<'IEDName' | 'Val'>[] = [
	{ tagName: 'IEDName', id: 'q1-p4-in-sub2-gcb1' },
	{ tagName: 'Val', id: 'q1-p4-lgos1-val' },
	{ tagName: 'IEDName', id: 'sub1-in-q1-p4-gcb1' },
	{ tagName: 'Val', id: 'sub1-lgos1-val' },
]

// What the report lists the commit does: once the update is applied, the registrations and supervision values the
// report listed as ending are gone, and those it did not list stay (or go with an element the update removes).
describe('tx.lifecycle.apply - the bookkeeping an IED update s report lists, every group at its suggestion or accepted', () => {
	type TestCase = SclTest.BaseXmlTestCase & {
		/** The inputs the report lists as ending, the bookkeeping it lists, what is gone once the update is applied. */
		expected: { inputs: string[]; listed: string[]; gone: string[] }
	}

	const testCases: SclTest.TestCases<TestCase> = {
		'Trip1 bound to SUB2 GCB1 and dropped → the registration of Q1_P4 in SUB2 GCB1 and the LGOS1 value listed, and both gone':
			{
				// the newer file's Inputs hold Trip2 and Spare1, no longer Trip1
				sourceXml: droppingTrip1,
				targetXml: projectNorth,
				expected: {
					inputs: ['trip1'],
					listed: ['q1-p4-in-sub2-gcb1', 'q1-p4-lgos1-val'],
					gone: ['q1-p4-in-sub2-gcb1', 'q1-p4-lgos1-val'],
				},
				unexpectedQueries: [
					'//default:IED[@name="SUB2"]//default:GSEControl[@name="GCB1"]/default:IEDName[text()="Q1_P4"]',
					'//default:Val[text()="SUB2LD1/LLN0.GCB1"]',
				],
			},
		'Trip1 dropped while the newer file sets a supervision source the project s settable value overrides → the LGOS1 value listed and gone, the newer file s never written':
			{
				// the newer file drops Trip1 and gives LGOS1 a settable source of its own, naming GCB9
				sourceXml: droppingTrip1Lgos1OwnSource,
				targetXml: projectNorth,
				expected: {
					inputs: ['trip1'],
					listed: ['q1-p4-in-sub2-gcb1', 'q1-p4-lgos1-val'],
					gone: ['q1-p4-in-sub2-gcb1', 'q1-p4-lgos1-val'],
				},
				unexpectedQueries: [
					'//default:IED[@name="SUB2"]//default:GSEControl[@name="GCB1"]/default:IEDName[text()="Q1_P4"]',
					'//default:Val[text()="SUB2LD1/LLN0.GCB1"]',
					'//default:Val[text()="LD1/LLN0.GCB9"]',
				],
			},
		'Trip2 still bound to SUB2 GCB1 when Trip1 is dropped → nothing listed, the registration and the value staying':
			{
				// the newer file's Inputs hold Trip2 and Spare1, no longer Trip1
				sourceXml: droppingTrip1,
				targetXml: projectNorthTwoInputs,
				expected: { inputs: ['trip1'], listed: [], gone: [] },
				expectedQueries: [
					'//default:IED[@name="SUB2"]//default:GSEControl[@name="GCB1"]/default:IEDName[text()="Q1_P4"]',
					'//default:IED[@name="Q1_P4"]//default:Val[text()="SUB2LD1/LLN0.GCB1"]',
				],
			},
		'Trip1 and Trip2 bound to SUB2 GCB1 and both dropped → the one registration and the one value listed, and gone once':
			{
				// the newer file's Inputs hold Spare1 only
				sourceXml: droppingTrip1AndTrip2,
				targetXml: projectNorthTwoInputs,
				expected: {
					inputs: ['trip1', 'trip2'],
					listed: ['q1-p4-in-sub2-gcb1', 'q1-p4-lgos1-val'],
					gone: ['q1-p4-in-sub2-gcb1', 'q1-p4-lgos1-val'],
				},
				unexpectedQueries: [
					'//default:IED[@name="SUB2"]//default:GSEControl[@name="GCB1"]/default:IEDName[text()="Q1_P4"]',
					'//default:Val[text()="SUB2LD1/LLN0.GCB1"]',
				],
			},
		'Trip1 dropped while the newer file writes a read-only supervision source on LGOS1 → the registration listed and gone, the value written by the update':
			{
				// LD1/LLN0.GCB9 names no control block of the project: the newer file's value, written as it is
				sourceXml: droppingTrip1Lgos1ReadOnlySource,
				targetXml: projectNorth,
				expected: {
					inputs: ['trip1'],
					listed: ['q1-p4-in-sub2-gcb1'],
					gone: ['q1-p4-in-sub2-gcb1'],
				},
				expectedQueries: [
					'//default:IED[@name="Q1_P4"]//default:DAI[@name="setSrcRef"][@valKind="RO"]/default:Val[text()="LD1/LLN0.GCB9"]',
				],
			},
		'Trip1 dropped while the newer file only gives LGOS1 a behaviour value → the LGOS1 value listed and gone, the behaviour value written':
			{
				// the newer file drops Trip1 and gives LGOS1 a behaviour value, its supervision source untouched
				sourceXml: droppingTrip1Lgos1BehValue,
				targetXml: projectNorth,
				expected: {
					inputs: ['trip1'],
					listed: ['q1-p4-in-sub2-gcb1', 'q1-p4-lgos1-val'],
					gone: ['q1-p4-in-sub2-gcb1', 'q1-p4-lgos1-val'],
				},
				expectedQueries: [
					'//default:IED[@name="Q1_P4"]//default:LN[@lnClass="LGOS"]/default:DOI[@name="Beh"]/default:DAI[@name="stVal"]/default:Val[text()="1"]',
				],
			},
		'Trip1 dropped while the newer file gives the setSrcRef of LGOS1 a short address and no value → the LGOS1 value listed and gone, the address written':
			{
				// the newer file drops Trip1 and gives the setSrcRef of LGOS1 an sAddr, no value
				sourceXml: droppingTrip1Lgos1SourceAddress,
				targetXml: projectNorth,
				expected: {
					inputs: ['trip1'],
					listed: ['q1-p4-in-sub2-gcb1', 'q1-p4-lgos1-val'],
					gone: ['q1-p4-in-sub2-gcb1', 'q1-p4-lgos1-val'],
				},
				expectedQueries: [
					'//default:IED[@name="Q1_P4"]//default:LN[@lnClass="LGOS"]/default:DOI[@name="GoCBRef"]/default:DAI[@name="setSrcRef"][@sAddr="GOOSE.SRC"]',
				],
			},
		'SUB2 holding the fix engineering right → the registration left as it is and staying, the LGOS1 value listed and gone':
			{
				// the newer file's Inputs hold Trip2 and Spare1, no longer Trip1
				sourceXml: droppingTrip1,
				targetXml: projectNorthSub2Fixed,
				expected: {
					inputs: ['trip1'],
					listed: ['q1-p4-lgos1-val'],
					gone: ['q1-p4-lgos1-val'],
				},
				expectedQueries: [
					'//default:IED[@name="SUB2"]//default:GSEControl[@name="GCB1"]/default:IEDName[text()="Q1_P4"]',
				],
			},
		'a fixed data set losing the XCBR1 Pos entry SUB1 subscribes to → the registration of SUB1 in GCB1 and SUB1 s value listed, and both gone':
			{
				// the device fixes its data sets and its DS1 no longer holds the XCBR1 Pos entry SUB1 subscribes to
				sourceXml: ds1DroppingPosEntryFixed,
				targetXml: projectNorth,
				expected: {
					inputs: ['sub1-in1'],
					listed: ['sub1-in-q1-p4-gcb1', 'sub1-lgos1-val'],
					gone: ['sub1-in-q1-p4-gcb1', 'sub1-lgos1-val'],
				},
				unexpectedQueries: [
					'//default:IED[@name="Q1_P4"]//default:IEDName[text()="SUB1"]',
					'//default:Val[text()="Q1_P4LD1/LLN0.GCB1"]',
				],
			},
		'the newer file dropping GCB1 → SUB1 s value listed and gone, the registration of SUB1 gone with GCB1':
			{
				// the newer file holds no GCB1, the control block SUB1 subscribes to
				sourceXml: droppingGcb1,
				targetXml: projectNorth,
				expected: {
					inputs: ['sub1-in1'],
					listed: ['sub1-lgos1-val'],
					gone: ['sub1-in-q1-p4-gcb1', 'sub1-lgos1-val'],
				},
				unexpectedQueries: [
					'//default:IED[@name="Q1_P4"]//default:GSEControl',
					'//default:Val[text()="Q1_P4LD1/LLN0.GCB1"]',
				],
			},
	}

	async function act({
		project,
		target,
		testCase,
	}: SclTest.ActParams<TestCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		const lifecycle = await templateBaseUpdate({
			project,
			target,
			sourceXml: testCase.sourceXml,
			targetInstance: Q1_P4,
		})
		const report = await reportOrFail(target.query.lifecycle.report(lifecycle))
		await target.transaction(async function applyTheUpdate(tx) {
			await tx.lifecycle.apply({
				...lifecycle,
				report,
				resolution: { decisions: suggestedOrAccepted(report) },
			})
		})
		const gone = await goneOf({ query: target.query })
		expect({ inputs: inputsOf(report), listed: listedOf(report), gone }).toEqual(testCase.expected)
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

/** Every group at its suggested action, but a group waiting for a decision, accepted. */
function suggestedOrAccepted(report: DiffReport): DecisionMap {
	return new Map(
		report.instances
			.flatMap((instance) => instance.groups)
			.map(function decisionOf(group): [string, GroupDecision] {
				return [group.id, group.requiresDecision ? 'accept' : group.suggestedAction]
			}),
	)
}

/** The inputs the report lists as ending, by id. */
function inputsOf(report: DiffReport): string[] {
	return (report.implementationConflicts?.lost ?? []).flatMap((entry) =>
		entry.kind === 'input-dropped' || entry.kind === 'subscription-lost' ? [entry.input.id] : [],
	)
}

/** The registrations the report lists as removed and the supervision values it lists, by id, once each. */
function listedOf(report: DiffReport): string[] {
	const lost = report.implementationConflicts?.lost ?? []
	return [
		...new Set(
			lost.flatMap((entry) =>
				entry.kind === 'input-dropped' || entry.kind === 'subscription-lost'
					? [
							...entry.registrations.flatMap((registration) =>
								'effect' in registration && registration.effect === 'deleted'
									? [registration.element.id]
									: [],
							),
							...entry.supervisions.map((supervision) => supervision.value.id),
						]
					: [],
			),
		),
	]
}

/** The bookkept registrations and values of the project no longer in it, by id. */
async function goneOf(params: { query: Core.Query<Config> }): Promise<string[]> {
	const records = await params.query.getRecords([...BOOKKEPT])
	return BOOKKEPT.flatMap((ref, position) => (records[position] ? [] : [ref.id]))
}
