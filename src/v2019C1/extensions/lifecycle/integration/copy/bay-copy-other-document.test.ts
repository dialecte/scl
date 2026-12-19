import { describeKeptReferenceGroups, describePlacedGroups } from './bay-copy-helpers'
import { B1_IN_VL1 } from './bay-copy-helpers.constants'
import { applyCopyFrom, keyOf, ref, reportCopyFrom } from './copy-helpers'
import applicationsXml from './fixtures/a-bay-holding-applications.xml?raw'
import sharedXml from './fixtures/a-bay-holding-shared-elements.xml?raw'
import busbarXml from './fixtures/a-bay-linked-to-a-busbar.xml?raw'
import icdXml from './fixtures/an-icd-holding-a-bay.xml?raw'
import isdXml from './fixtures/an-isd-holding-a-bay.xml?raw'
import ssdXml from './fixtures/an-ssd-holding-a-bay.xml?raw'
import holdingNothingXml from './fixtures/another-ssd-with-a-header-holding-nothing.xml?raw'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { SsdCopyCase } from './copy-helpers.types'
import type { Scl } from '@/v2019C1/config'
import type { DiffReport } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'

// a-bay-linked-to-a-busbar.xml: B1's t2, t-tw and np name W1 of B0, a bay the target does not hold. another-ssd-with-a-header-holding-nothing.xml:
// S9/VL9 holding the empty bays B9 and B8. a-bay-holding-shared-elements.xml: B1 holds F1 with CATV and RV of VL1.

const TO_VL9: SsdCopyCase = {
	verb: 'ssd',
	ref: B1_IN_VL1.ref,
	anchor: ref('VoltageLevel', 't-vl9'),
}
/** The Bay and the VoltageLevel of the ISD, and the VoltageLevel of the target a Bay of the ISD would land under. */
const ISD_BAY = ref('Bay', 'i-b8')
const ISD_VL = ref('VoltageLevel', 'i-vl8')
const SSD_BAY = ref('Bay', 'i-b8')
const COPY_IN_VL9 = '//default:VoltageLevel[@name="VL9"]/default:Bay[@name="B1"]'

/** Each reference the report tells dropped with no choice: its family, its holder, what is done to it. */
function describeDropped(report: DiffReport): string[] {
	return (report.warnings ?? [])
		.flatMap((warning) =>
			warning.code === 'copy-reference-dropped'
				? [`${warning.family} ${warning.holder.id} ${warning.effect}`]
				: [],
		)
		.sort()
}

// A Bay is copied into another document of the project as into its own: its nodes pathed from where it lands, what names
// nothing in the target dropped with no choice and told.
describe('bay copy from another document - the copy written in the target', () => {
	type CopiedCase = SclTest.BaseXmlTestCase & { targetXml: string }

	const testCases: SclTest.TestCases<CopiedCase> = {
		// B0 and its W1 are absent from the target
		'B1 to VL9 of another document → B1 under VL9, its nodes and its own terminals pathed under S9/VL9/B1':
			{
				sourceXml: busbarXml,
				targetXml: holdingNothingXml,
				expectedQueries: [
					`${COPY_IN_VL9}/default:ConnectivityNode[@name="L1"][@pathName="S9/VL9/B1/L1"]`,
					`${COPY_IN_VL9}/default:ConductingEquipment[@name="QA1"]/default:Terminal[@name="T1"][@connectivityNode="S9/VL9/B1/L1"][@substationName="S9"][@voltageLevelName="VL9"]`,
				],
				// the copy's own node carries a uuid of its own (6:1056); a copy records no file and keeps no instantiate lineage
				unexpectedQueries: [
					`${COPY_IN_VL9}/default:ConnectivityNode[@uuid="n1"]`,
					`${COPY_IN_VL9}//*[@templateUuid]`,
					'//default:SclFileReference',
				],
			},
		// B1's t2, t-tw and np name W1 of B0, which the copy does not hold
		'B1 to VL9 of another document → the terminals and the neutral point naming W1 dropped; QA1 and TR1 stay':
			{
				sourceXml: busbarXml,
				targetXml: holdingNothingXml,
				expectedQueries: [
					`${COPY_IN_VL9}/default:ConductingEquipment[@name="QA1"]`,
					`${COPY_IN_VL9}/default:PowerTransformer[@name="TR1"]/default:TransformerWinding[@name="TW1"]`,
				],
				unexpectedQueries: [
					`${COPY_IN_VL9}//*[@cNodeUuid="n9"]`,
					`${COPY_IN_VL9}/default:ConductingEquipment[@name="QA1"]/default:Terminal[@name="T2"]`,
					'//default:Bay[@name="B0"]',
					`${COPY_IN_VL9}//*[@templateUuid]`,
					'//default:SclFileReference',
				],
			},
		// the target lacks the category of VL1: created under the copied Bay, as the fsd copy creates one beside what it copies
		'B1 to VL9 of another document → the category CATV created under the copy, naming the copy of F1':
			{
				sourceXml: sharedXml,
				targetXml: holdingNothingXml,
				expectedQueries: [
					`${COPY_IN_VL9}/default:Private/v2019C1:FunctionCategory[@name="CATV"]/v2019C1:FunctionCatRef[@function="S9/VL9/B1/F1"]`,
				],
			},
		// F1 is no Application's function: it joins no role and creates none (the fsd copy, `joinFunctionRoles`)
		'B1 to VL9 of another document → no role RV written for the standalone F1': {
			sourceXml: sharedXml,
			targetXml: holdingNothingXml,
			expectedQueries: [COPY_IN_VL9],
			unexpectedQueries: ['//v2019C1:AllocationRole[@name="RV"]'],
		},
	}

	async function act({
		source,
		target,
	}: SclTest.ActParams<CopiedCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		await expect(applyCopyFrom({ target, sourceQuery: source.query, copy: TO_VL9 })).resolves.toBe(
			'committed',
		)
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

describe('bay copy from another document - the references told', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase & { targetXml: string }> = {
		// B1's t2, t-tw and np name W1 of B0, which the copy does not hold
		'B1 to VL9 of another document → the three references to W1 dropped with no choice, no group to decide':
			{
				sourceXml: busbarXml,
				targetXml: holdingNothingXml,
			},
	}

	async function act({
		source,
		target,
	}: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const report = await reportCopyFrom({ target, sourceQuery: source.query, copy: TO_VL9 })
		expect({
			dropped: describeDropped(report),
			groups: describeKeptReferenceGroups(report),
		}).toEqual({
			dropped: [
				'terminal-node np deleted',
				'terminal-node t-tw deleted',
				'terminal-node t2 deleted',
			],
			groups: [],
		})
	}

	runSclTestCases.withoutExport({ testCases, act })
})

type RefusedCase = SclTest.BaseXmlTestCase & {
	targetXml: string
	expected: { key: string; meta: object }
}

/** The refusal of the report of B1's copy under VL9, or `reported`. */
async function refusalOf(params: {
	target: Scl.Document
	sourceQuery: Scl.Query
	copy: SsdCopyCase
}): Promise<unknown> {
	return reportCopyFrom(params).then(
		() => 'reported',
		(error: unknown) => ({ key: keyOf(error), meta: toDialecteError(error)?.meta }),
	)
}

// A copy reads a project document that is an SSD or an SCD: an ISD as the source is refused.
describe('bay copy from another document - the document it reads', () => {
	const testCases: SclTest.TestCases<RefusedCase> = {
		// an ISD declaring its type in its Header, holding the bay B8
		'B8 of an ISD copied into an SSD → OPTION_NOT_AVAILABLE, source ISD': {
			sourceXml: isdXml,
			targetXml: holdingNothingXml,
			expected: { key: 'OPTION_NOT_AVAILABLE', meta: { option: 'source', value: 'ISD' } },
		},
	}

	async function act({ testCase, source, target }: SclTest.ActParams<RefusedCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const refused = refusalOf({
			target,
			sourceQuery: source.query,
			copy: { verb: 'ssd', ref: ISD_BAY, anchor: TO_VL9.anchor },
		})
		await expect(refused).resolves.toMatchObject(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// It is pasted into a project document: an ISD as the target is refused.
describe('bay copy from another document - the document it writes', () => {
	const testCases: SclTest.TestCases<RefusedCase> = {
		// B1's t2, t-tw and np name W1 of B0, which the copy does not hold
		'B1 copied into an ISD → OPTION_NOT_AVAILABLE, target ISD': {
			sourceXml: busbarXml,
			targetXml: isdXml,
			expected: { key: 'OPTION_NOT_AVAILABLE', meta: { option: 'target', value: 'ISD' } },
		},
		// an ICD may hold a Substation section, and is a device file all the same: one IED each, no bay pasted into it
		'B1 copied into an ICD → OPTION_NOT_AVAILABLE, target ICD': {
			sourceXml: busbarXml,
			targetXml: icdXml,
			expected: { key: 'OPTION_NOT_AVAILABLE', meta: { option: 'target', value: 'ICD' } },
		},
	}

	async function act({ testCase, source, target }: SclTest.ActParams<RefusedCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const refused = refusalOf({
			target,
			sourceQuery: source.query,
			copy: { verb: 'ssd', ref: B1_IN_VL1.ref, anchor: ISD_VL },
		})
		await expect(refused).resolves.toMatchObject(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// An SSD declaring its type in its Header is read as a source, as an untyped one is.
describe('bay copy from another document - an SSD typed in its Header as the source', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase & { targetXml: string }> = {
		// an SSD holding the bay B8 of S8/VL8
		'B8 of an SSD copied to VL9 of another document → reported: one added Bay': {
			sourceXml: ssdXml,
			targetXml: holdingNothingXml,
		},
	}

	async function act({
		source,
		target,
	}: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const report = reportCopyFrom({
			target,
			sourceQuery: source.query,
			copy: { verb: 'ssd', ref: SSD_BAY, anchor: TO_VL9.anchor },
		}).then(describePlacedGroups)
		await expect(report).resolves.toEqual(['added Bay'])
	}

	runSclTestCases.withoutExport({ testCases, act })
})

/** The refusal of a decision leaving H1 out. */
const LEAVE_OUT_REFUSED = {
	key: 'OPTION_NOT_AVAILABLE',
	meta: { option: 'leave-out', value: 'Function', sourceId: 'h1', reason: 'copy-not-offered' },
}

// What an Application of the Bay composes outside it is copied with it from another document: left out, it would be
// nowhere in the target.
describe('bay copy from another document - a function left out, refused', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase & { targetXml: string }> = {
		// A1 of B1 composes H1 of VL1, outside the Bay
		'B1 to VL9, H1 left out → OPTION_NOT_AVAILABLE { leave-out, Function, h1 }': {
			sourceXml: applicationsXml,
			targetXml: holdingNothingXml,
		},
	}

	async function act({
		source,
		target,
	}: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const refused = reportCopyFrom({
			target,
			sourceQuery: source.query,
			copy: TO_VL9,
			resolution: { decisions: new Map([['Function:h1', 'skip']]) },
		}).then(
			() => 'reported',
			(error: unknown) => ({ key: keyOf(error), meta: toDialecteError(error)?.meta }),
		)
		await expect(refused).resolves.toEqual(LEAVE_OUT_REFUSED)
	}

	runSclTestCases.withoutExport({ testCases, act })
})
