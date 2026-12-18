import { applyCopyFrom, keyOf, ref, reportCopyFrom } from './copy-helpers'
import { b3LandsOn, describeLevelRows } from './copy-placement-helpers'
import rolesXml from './fixtures/a-function-in-roles.xml?raw'
import functionXml from './fixtures/a-function-to-copy.xml?raw'
import overTwoBaysXml from './fixtures/an-application-over-two-bays.xml?raw'
import holdingNothingXml from './fixtures/another-ssd-holding-nothing.xml?raw'
import projectSsdXml from './fixtures/another-ssd-of-the-project.xml?raw'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { CopyCase } from './copy-helpers.types'
import type { Resolution } from '@/v2019C1/extensions/lifecycle/contract.types'
import type { CopyUnbind } from '@/v2019C1/extensions/lifecycle/copy/copy.types'
import type { DiffReport } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'

// a-function-to-copy.xml: S1/VL1/B1 holds category C1 (c1) naming F1, variable V1 (v1) applying to F1, and F1 (f1) whose
// PTRC1 (ln1) is bound to P1 with its mapping and ExtRef input, and whose CSWI1 (ln4) is bound to S_IED.
// a-function-in-roles.xml: S1/VL1/B1 holds C1 (c1) naming F1 and F3, role R (r) allocating F1 and F3, R2 (r2) allocating
// F1's SF1; F1 (f1), SF1 (sf1), F3.
// an-application-over-two-bays.xml: A2 composes F1 (in S1/VL1/B1) and F4 (in S1/VL1/B3).
// another-ssd-of-the-project.xml: S9/VL9/B9 (t-b9) holds C1 (c1, record t-c1), C2 (c-other, record t-c-other), R (r,
// record t-r), R2 (r2, record t-r2), V1 (v1, record t-v1) — each naming F0 —, and F0.
// another-ssd-holding-nothing.xml: S9/VL9 (t-vl9) holds the empty bays B9 (t-b9) and B8 (t-b8).

const B9 = ref('Bay', 't-b9')
const F1_TO_B9: CopyCase = { verb: 'fsd', ref: ref('Function', 'f1'), anchor: B9 }
const IN_B9 = '//default:Bay[@name="B9"]'
const COPIED_F1 = `${IN_B9}/default:Function[@name="F1"]`

// Across documents a shared element (a category, a role) is no lock: its row is a choice, onto the element of the same
// uuid where the target holds one, the other candidates offered.
describe('copy from another document - the shared rows, a choice', () => {
	type RowsCase = SclTest.BaseXmlTestCase & { targetXml: string; copy: CopyCase; rows: string[] }

	const testCases: SclTest.TestCases<RowsCase> = {
		'F1 to B9 of a document holding C1 → C1 onto its C1 by uuid, open': {
			sourceXml: functionXml,
			targetXml: projectSsdXml,
			copy: F1_TO_B9,
			rows: ['FunctionCategory c1 → t-c1 (lineage) open'],
		},
		'F1 to B9 of a document holding no category → C1 created, open': {
			sourceXml: functionXml,
			targetXml: holdingNothingXml,
			copy: F1_TO_B9,
			rows: ['FunctionCategory c1 → create (none) open'],
		},
		'F1 in roles to B9 of a document holding R, R2 and C1 → each onto its own by uuid, open': {
			sourceXml: rolesXml,
			targetXml: projectSsdXml,
			copy: F1_TO_B9,
			rows: [
				'AllocationRole r → t-r (lineage) open',
				'AllocationRole r2 → t-r2 (lineage) open',
				'FunctionCategory c1 → t-c1 (lineage) open',
			],
		},
		// the same file imported a second time: every uuid resolves, by the target's own records; beside itself, a copy
		// inside one document would lock each row
		'F1 in roles beside itself in B1 of the same file imported again → each onto the target element, open, not locked':
			{
				sourceXml: rolesXml,
				targetXml: rolesXml,
				copy: { verb: 'fsd', ref: ref('Function', 'f1'), anchor: ref('Bay', 'b1') },
				rows: [
					'AllocationRole r → r (lineage) open',
					'AllocationRole r2 → r2 (lineage) open',
					'FunctionCategory c1 → c1 (lineage) open',
				],
			},
	}

	async function act({ testCase, source, target }: SclTest.ActParams<RowsCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const rows = reportCopyFrom({ target, sourceQuery: source.query, copy: testCase.copy }).then(
			describeSharedRows,
		)
		await expect(rows).resolves.toEqual(testCase.rows)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// The apply joins the shared elements as their rows say: the copy named once by the element it maps onto, a created
// category under where the copy lands, no role created; a choice the consumer made honoured.
describe('copy from another document - the shared elements, joined as decided', () => {
	type JoinedCase = SclTest.BaseXmlTestCase & {
		targetXml: string
		copy: CopyCase
		resolution?: Resolution
	}

	const testCases: SclTest.TestCases<JoinedCase> = {
		'F1 to B9 of a document holding C1 → its C1 classifies the copy, no second C1': {
			sourceXml: functionXml,
			targetXml: projectSsdXml,
			copy: F1_TO_B9,
			expectedQueries: [
				`${IN_B9}//v2019C1:FunctionCategory[@uuid="c1"]/v2019C1:FunctionCatRef[@function="S9/VL9/B9/F1"]`,
			],
			unexpectedQueries: [`${IN_B9}//v2019C1:FunctionCategory[@name="C1"][not(@uuid="c1")]`],
		},
		'F1 to B9 of a document holding no category → a C1 of its own created in B9, classifying the copy':
			{
				sourceXml: functionXml,
				targetXml: holdingNothingXml,
				copy: F1_TO_B9,
				expectedQueries: [
					`${IN_B9}//v2019C1:FunctionCategory[@name="C1"][not(@uuid="c1")]/v2019C1:FunctionCatRef[@function="S9/VL9/B9/F1"]`,
				],
			},
		'F1 to B9, C1 chosen onto C2 → C2 classifies the copy, C1 does not': {
			sourceXml: functionXml,
			targetXml: projectSsdXml,
			copy: F1_TO_B9,
			resolution: {
				mappings: new Map([['c1', { existing: ref('FunctionCategory', 't-c-other') }]]),
			},
			expectedQueries: [
				`${IN_B9}//v2019C1:FunctionCategory[@uuid="c-other"]/v2019C1:FunctionCatRef[@function="S9/VL9/B9/F1"]`,
			],
			unexpectedQueries: [
				`${IN_B9}//v2019C1:FunctionCategory[@uuid="c1"]/v2019C1:FunctionCatRef[@function="S9/VL9/B9/F1"]`,
			],
		},
		'F1 in roles to B9 of a document holding R and R2 → R allocates the copy, R2 its SF1, no role created':
			{
				sourceXml: rolesXml,
				targetXml: projectSsdXml,
				copy: F1_TO_B9,
				expectedQueries: [
					`${IN_B9}//v2019C1:AllocationRole[@uuid="r"]/v2019C1:FunctionRef[@function="S9/VL9/B9/F1"]`,
					`${IN_B9}//v2019C1:AllocationRole[@uuid="r2"]/v2019C1:FunctionRef[@function="S9/VL9/B9/F1/SF1"]`,
				],
				unexpectedQueries: [`${IN_B9}//v2019C1:AllocationRole[not(@uuid="r") and not(@uuid="r2")]`],
			},
		'F1 in roles to B9 of a document holding no role → copied, no role written': {
			sourceXml: rolesXml,
			targetXml: holdingNothingXml,
			copy: F1_TO_B9,
			expectedQueries: [COPIED_F1],
			unexpectedQueries: ['//v2019C1:AllocationRole'],
		},
		// a FunctionRef / FunctionCatRef of the target names the original's uuid: the copy's is added, never paired with it
		'F1 in roles beside itself in B1 of the same file imported again → C1, R and R2 of the target each name the copy too':
			{
				sourceXml: rolesXml,
				targetXml: rolesXml,
				copy: { verb: 'fsd', ref: ref('Function', 'f1'), anchor: ref('Bay', 'b1') },
				expectedQueries: [
					'//v2019C1:FunctionCategory[@uuid="c1"]/v2019C1:FunctionCatRef[@function="S1/VL1/B1/F1_1"]',
					'//v2019C1:FunctionCategory[@uuid="c1"]/v2019C1:FunctionCatRef[@function="S1/VL1/B1/F1"][@functionUuid="f1"]',
					'//v2019C1:AllocationRole[@uuid="r"]/v2019C1:FunctionRef[@function="S1/VL1/B1/F1_1"]',
					'//v2019C1:AllocationRole[@uuid="r2"]/v2019C1:FunctionRef[@function="S1/VL1/B1/F1_1/SF1"]',
				],
			},
		// a variable is copied with the copy, a uuid of its own: the target's V1 of the same uuid is not stood on
		'F1 to B9 of a document holding V1 → the copy gets a V1 of its own; the target V1 applies to F0 only':
			{
				sourceXml: functionXml,
				targetXml: projectSsdXml,
				copy: F1_TO_B9,
				expectedQueries: [
					`${IN_B9}//v2019C1:Variable[not(@uuid="v1")]/v2019C1:VariableApplyTo[@element="S9/VL9/B9/F1"]`,
					`${IN_B9}//v2019C1:Variable[@uuid="v1"][count(v2019C1:VariableApplyTo)=1]/v2019C1:VariableApplyTo[@elementUuid="f0"]`,
				],
			},
	}

	async function act({
		testCase,
		source,
		target,
	}: SclTest.ActParams<JoinedCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		await expect(
			applyCopyFrom({
				target,
				sourceQuery: source.query,
				copy: testCase.copy,
				resolution: testCase.resolution,
			}),
		).resolves.toBe('committed')
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// A copied function joins the roles it can, it creates none: a choice creating a role is refused, by the report and the
// apply alike.
describe('copy from another document - a role created, refused', () => {
	type RefusedCase = SclTest.BaseXmlTestCase & { targetXml: string }

	const testCases: SclTest.TestCases<RefusedCase> = {
		'F1 in roles to B9, R chosen created → OPTION_NOT_AVAILABLE { mappings, create, r }': {
			sourceXml: rolesXml,
			targetXml: holdingNothingXml,
		},
	}

	async function act({ source, target }: SclTest.ActParams<RefusedCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const resolution: Resolution = { mappings: new Map([['r', { create: {} }]]) }
		const refused = reportCopyFrom({
			target,
			sourceQuery: source.query,
			copy: F1_TO_B9,
			resolution,
		}).then(
			() => 'reported',
			(error: unknown) => {
				const refusal = toDialecteError(error)
				return { key: refusal?.key, meta: refusal?.meta }
			},
		)
		await expect(refused).resolves.toEqual({
			key: 'OPTION_NOT_AVAILABLE',
			meta: { option: 'mappings', value: 'create', sourceId: 'r', reason: 'copy-not-offered' },
		})
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// The copy releases its LNodes from their IED as inside one document: the report lists it, the apply writes it.
describe('copy from another document - the LNodes it releases', () => {
	const RELEASED: CopyUnbind[] = [
		{
			lnode: {
				element: { tagName: 'LNode', id: 'ln1' },
				written: { iedName: 'None', lnInst: '1' },
				removed: ['ldInst', 'lnUuid', 'prefix'],
			},
			references: [
				{
					element: { tagName: 'DOS', id: 'ln1-op' },
					written: {},
					removed: ['mappedDoName', 'mappedLnUuid'],
				},
				{
					element: { tagName: 'SourceRef', id: 'trip-input' },
					written: {},
					removed: ['extRefAddr', 'extRefUuid'],
				},
			],
		},
		{
			lnode: {
				element: { tagName: 'LNode', id: 'ln4' },
				written: { iedName: 'None' },
				removed: ['ldInst', 'lnUuid'],
			},
			specNaming: {
				element: { tagName: 'LNodeSpecNaming', id: 'ln4-naming' },
				written: {},
				removed: ['sIedName'],
			},
			references: [],
		},
	]

	type ReleasedCase = SclTest.BaseXmlTestCase & { targetXml: string }

	const testCases: SclTest.TestCases<ReleasedCase> = {
		'F1 to B9 → PTRC1 and CSWI1 released as listed, the report listing what the apply writes': {
			sourceXml: functionXml,
			targetXml: holdingNothingXml,
			expectedQueries: [
				`${COPIED_F1}/default:LNode[@lnClass="PTRC"][@lnInst="1"][@iedName="None"][not(@ldInst)][not(@prefix)][not(@lnUuid)]`,
				`${COPIED_F1}/default:LNode[@lnClass="CSWI"][@iedName="None"][not(@ldInst)][not(@lnUuid)]/default:Private/v2019C1:LNodeSpecNaming[@sLdInst="LD0"][not(@sIedName)]`,
				`${COPIED_F1}//v2019C1:SourceRef[@input="Trip"][not(@extRefUuid)][not(@extRefAddr)]`,
			],
		},
	}

	async function act({
		source,
		target,
	}: SclTest.ActParams<ReleasedCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		const released = reportCopyFrom({ target, sourceQuery: source.query, copy: F1_TO_B9 }).then(
			async function thenApply(report) {
				const applied = await applyCopyFrom({ target, sourceQuery: source.query, copy: F1_TO_B9 })
				return { unbinds: report.unbinds, applied }
			},
			keyOf,
		)
		await expect(released).resolves.toStrictEqual({ unbinds: RELEASED, applied: 'committed' })
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// The functions of an application over two levels land by one row per source level, its candidates read in the target.
describe('copy from another document - the functions landed by their level rows', () => {
	type LandedCase = SclTest.BaseXmlTestCase & {
		targetXml: string
		resolution?: Resolution
		rows: string[]
	}

	const A2_TO_VL9: CopyCase = {
		verb: 'asd',
		ref: ref('Application', 'a2'),
		anchor: ref('VoltageLevel', 't-vl9'),
	}

	const testCases: SclTest.TestCases<LandedCase> = {
		'A2 to VL9, B3 chosen onto B8 → B1 onto VL9 itself, B3 onto B8; F1 under VL9, F4 in B8': {
			sourceXml: overTwoBaysXml,
			targetXml: holdingNothingXml,
			resolution: b3LandsOn(ref('Bay', 't-b8')),
			rows: [
				'Bay b1 → t-vl9 (anchor) [t-vl9 t-b8 t-b9]',
				'Bay b3 → t-b8 (decision) [t-vl9 t-b8 t-b9]',
			],
			expectedQueries: [
				'//default:VoltageLevel[@name="VL9"]/default:Function[@name="F1"]',
				'//default:Bay[@name="B8"]/default:Function[@name="F4"]',
				'//default:VoltageLevel[@name="VL9"]//v2019C1:Application[@name="A2"]',
			],
		},
	}

	async function act({
		testCase,
		source,
		target,
	}: SclTest.ActParams<LandedCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		const params = {
			target,
			sourceQuery: source.query,
			copy: A2_TO_VL9,
			resolution: testCase.resolution,
		}
		const landed = reportCopyFrom(params).then(async function thenApply(report) {
			return { rows: describeLevelRows(report), applied: await applyCopyFrom(params) }
		}, keyOf)
		await expect(landed).resolves.toEqual({ rows: testCase.rows, applied: 'committed' })
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

/** Each shared row of the report: source element, landing (or `create`), why, locked or open. */
function describeSharedRows(report: DiffReport): string[] {
	return report.instances
		.flatMap((instance) => instance.mappings)
		.filter((mapping) => mapping.kind === 'shared')
		.map(function describeRow(mapping) {
			const landing =
				mapping.mapping && 'existing' in mapping.mapping ? mapping.mapping.existing.id : 'create'
			const state = mapping.locked ? 'locked' : 'open'
			return `${mapping.tagName} ${mapping.id} → ${landing} (${mapping.reason}) ${state}`
		})
		.sort()
}
