import iidOfAnotherProject from '../../apply/fixtures/iid-p1-with-its-min-requested-scd-file.xml?raw'
import projectEmpty from '../../apply/fixtures/project-p-empty.xml?raw'
import { importSource, onlyIed, projectRoot } from '../../apply/ied-placement-test-steps'
import twoBaysXml from '../../move/fixtures/two-bays-and-two-voltage-levels.xml?raw'
import { missingAppliedRefs } from './__tests__/report-after-commit-helpers'
import { decisionsOf } from './copy-applied-ref-helpers'
import { copyTarget, ref } from './copy-helpers'
import fnXml from './fixtures/a-function-to-copy-three-outside-signals.xml?raw'
import appXml from './fixtures/an-application-signalling-outside-with-a-terminal.xml?raw'
import anotherXml from './fixtures/another-scd-of-the-project.xml?raw'
import iedsXml from './fixtures/ieds-to-copy.scd.xml?raw'
import iidOfThisProject from './fixtures/report-after-commit/iid-p1-listing-the-project-scd.xml?raw'
import { PROJECT_ROOT } from './ied-copy-helpers.constants'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { MissingAppliedRefsParams } from './__tests__/report-after-commit-helpers.types'
import type { CopyCase } from './copy-helpers.types'
import type { GroupDecision } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'

// ieds-to-copy.scd.xml: P1 subscribes gcb1 of P2 by in1 and by an input without internal address, reads rcb1 (in3) and
// rcb2 (in4) of P2, and controls P2's GGIO1 by an ExtCtrl holding nothing but that binding. P2 subscribes gcb9 of P9 (in9)
// and gcb8 of P8 (in8), each with an internal address. Only P2 lists the project's own file
// in a MinRequestedSCDFiles: P1 holds none, so the two P1 rows below carry no entry to fold (no stale name is possible).
// a-function-to-copy-three-outside-signals.xml: F1 (B1) holds PTRC1 and the breaker QA1 whose Terminal names B1's node L1.
// an-application-signalling-outside-with-a-terminal.xml: A7 composes F7, signalling outside; B3 holds nothing in both.
// another-scd-of-the-project.xml (root `target`): N1, P9 (the source's P9 by uuid) and P3; no P8, no P2.

/** The report names at least one record, and none of them is missing: a report that annotates nothing is no true one. */
async function expectReportTrue(params: MissingAppliedRefsParams): Promise<void> {
	const { scanned, missing } = await missingAppliedRefs(params)
	expect(scanned).toBeGreaterThan(0)
	expect(missing).toEqual([])
}

const P1: CopyCase = { verb: 'ied', ref: ref('IED', 'p1'), anchor: PROJECT_ROOT }
const P2: CopyCase = { verb: 'ied', ref: ref('IED', 'p2'), anchor: PROJECT_ROOT }
const P2_TO_TARGET: CopyCase = { verb: 'ied', ref: ref('IED', 'p2'), anchor: ref('SCL', 'target') }
const F1_TO_B3: CopyCase = { verb: 'fsd', ref: ref('Function', 'f1'), anchor: ref('Bay', 'b3') }
const F1_TO_B2 = { ref: ref('Function', 'f1'), parent: ref('Bay', 'b2') }
const A7_TO_B3: CopyCase = { verb: 'asd', ref: ref('Application', 'a7'), anchor: ref('Bay', 'b3') }

// The report a copy returns is read once the transaction has committed, so every commit hook ran: no node of it and no
// mapping of it names a record the document no longer holds.
describe('copy - the report committed names no missing record', () => {
	type CommittedCase = SclTest.BaseXmlTestCase & {
		copy: CopyCase
		decisions: Readonly<Record<string, GroupDecision>>
	}

	const testCases: SclTest.TestCases<CommittedCase> = {
		// P2 lists the project's own file: the copy's entry meets the one the sync staged
		'IED P2 beside itself, inputs dropped → none': {
			sourceXml: iedsXml,
			copy: P2,
			decisions: { input: 'skip' },
		},
		'IED P2 beside itself, inputs kept → none': {
			sourceXml: iedsXml,
			copy: P2,
			decisions: { input: 'accept' },
		},
		// P1 holds no entry of the project: nothing to fold
		'IED P1 beside itself, inputs dropped and output kept → none': {
			sourceXml: iedsXml,
			copy: P1,
			decisions: { input: 'skip', output: 'accept' },
		},
		'IED P1 beside itself, inputs and output kept → none': {
			sourceXml: iedsXml,
			copy: P1,
			decisions: { input: 'accept', output: 'accept' },
		},
		'F1 to B3, references dropped → none': {
			sourceXml: fnXml,
			copy: F1_TO_B3,
			decisions: { 'source-signal': 'skip', 'terminal-node': 'skip' },
		},
		'A7 to B3, references dropped → none': {
			sourceXml: appXml,
			copy: A7_TO_B3,
			decisions: {
				'function-reference': 'skip',
				'control-signal': 'skip',
				'source-signal': 'skip',
				'terminal-node': 'skip',
			},
		},
	}

	async function act({ source, testCase }: SclTest.ActParams<CommittedCase>): Promise<void> {
		const document = source
		const lifecycle = copyTarget({ sourceQuery: source.query, copy: testCase.copy })
		const report = await document.query.lifecycle.report(lifecycle)
		await document.transaction(async function applyTheCopy(tx) {
			await tx.lifecycle.apply({
				...lifecycle,
				report,
				resolution: { decisions: decisionsOf({ families: testCase.decisions }) },
			})
		})

		await expectReportTrue({ query: document.query, report })
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// ieds-to-copy.scd.xml into another-scd-of-the-project.xml: the target's Header uuid (...070) differs from the source's
// (...029), so the entry the clone holds names the source project and nothing folds. Today the copied IED holds that entry
// and the one the sync staged for the target's file (the target held none); after the stamp lot (provisional) it holds
// the target's alone, the copy leaving the source's out.
describe('copy into another document - the report committed names no missing record', () => {
	type IntoTargetCase = SclTest.BaseXmlTestCase & {
		copy: CopyCase
		decisions: Readonly<Record<string, GroupDecision>>
	}

	const testCases: SclTest.TestCases<IntoTargetCase> = {
		"IED P2 into another document, inputs dropped → none, the copy holding the source project's entry and the target's":
			{
				sourceXml: iedsXml,
				targetXml: anotherXml,
				copy: P2_TO_TARGET,
				decisions: { input: 'skip' },
				expectedQueries: [
					'//default:IED[default:MinRequestedSCDFiles[count(default:MinRequestedSCDFile)=2]/default:MinRequestedSCDFile[@fileUuid="a0000000-0000-4000-8000-000000000029"][@version="1"][@revision="A"]][default:MinRequestedSCDFiles/default:MinRequestedSCDFile[@fileUuid="a0000000-0000-4000-8000-000000000070"][@version="1"][@revision="A"]]',
				],
			},
	}

	async function act({
		source,
		target,
		testCase,
	}: SclTest.ActParams<IntoTargetCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		const lifecycle = copyTarget({ sourceQuery: source.query, copy: testCase.copy })
		const report = await target.query.lifecycle.report(lifecycle)
		await target.transaction(async function applyTheCopy(tx) {
			await tx.lifecycle.apply({
				...lifecycle,
				report,
				resolution: { decisions: decisionsOf({ families: testCase.decisions }) },
			})
		})

		await expectReportTrue({ query: target.query, report })
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// An IID placed clones its IED record by record like a copy does. project-p-empty.xml: the project P (Header uuid
// b...0001), no IED.
describe('apply - the report of an IID placed, committed, names no missing record', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		// the IID lists the SCD of the project P it is placed in
		"an IID listing this project's SCD → none": {
			sourceXml: iidOfThisProject,
			targetXml: projectEmpty,
		},
		// the IID lists the SCD of another project; it holds no trigger content, so the placement stages no entry: a plain clone
		"an IID listing another project's SCD → none": {
			sourceXml: iidOfAnotherProject,
			targetXml: projectEmpty,
		},
	}

	async function act({
		project,
		target,
		testCase,
	}: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const sourceQuery = await importSource({ project, xml: testCase.sourceXml, fileName: 'P1.iid' })
		const lifecycle = {
			verb: 'ied',
			sourceQuery,
			ref: await onlyIed({ sourceQuery }),
			anchor: await projectRoot(target.query),
			scenario: 'fork',
		} as const
		const report = await target.query.lifecycle.report(lifecycle)
		const iedGroup = report.instances
			.flatMap((instance) => instance.groups)
			.find((group) => group.primary.tagName === 'IED')
		if (!iedGroup) throw new Error('the report lists no IED group')
		await target.transaction(async function placeTheIid(tx) {
			await tx.lifecycle.apply({
				...lifecycle,
				report,
				resolution: { decisions: new Map([[iedGroup.id, 'accept']]) },
			})
		})

		await expectReportTrue({ query: target.query, report })
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// A move keeps the identity of the element it moves: its report names it by its own ref, which the commit leaves.
describe('applyMove - the report of a move, committed, names no missing record', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		// two-bays-and-two-voltage-levels.xml: S1/VL1/B1 holds F1, S1/VL1/B2 holds F2
		'F1 to B2 → none': { sourceXml: twoBaysXml },
	}

	async function act({ source }: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<void> {
		const report = await source.transaction(async function moveTheFunction(tx) {
			const reported = await tx.lifecycle.reportMove(F1_TO_B2)
			await tx.lifecycle.applyMove(F1_TO_B2)
			return reported
		})

		await expectReportTrue({ query: source.query, report })
	}

	runSclTestCases.withoutExport({ testCases, act })
})
