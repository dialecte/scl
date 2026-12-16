import iidAddressed10009 from '../../update/transaction/fixtures/iid-connection-update/iid-p1-addressed-10-0-0-9.xml?raw'
import iidGcb1OnAnotherMac from '../../update/transaction/fixtures/iid-connection-update/iid-p1-gcb1-on-another-mac.xml?raw'
import iidMsvcb1OnAnotherAppid from '../../update/transaction/fixtures/iid-connection-update/iid-p1-msvcb1-on-another-appid.xml?raw'
import projectNorth from '../../update/transaction/fixtures/iid-connection-update/project-north-with-p1-addressed-on-w1.xml?raw'

import { describe, expect } from 'vitest'

import {
	countedApply,
	countedReport,
	iidUpdateOfP1,
} from '@/v2019C1/extensions/lifecycle/update/transaction/__tests__/iid-connection-update-test-steps'
import { runSclTestCases } from '@/v2019C1/test'

import type { SclTest } from '@/v2019C1/test'

type ReadCounts = { own: number; document: number }

type ReadsCase = SclTest.BaseXmlTestCase & { expected: ReadCounts }

type AppliesCase = SclTest.BaseXmlTestCase & {
	/** The other IID; each IID is applied on a copy of the project of its own, opened alike. */
	otherSourceXml: string
	projectXml: string
}

// The report of an update from an IID reads the project 17 times through its own methods, 144 with its `any`, when no
// address value changes (the IED's entry for the project's own file is not paired, so not read for it). A changed connection address reads its connection and its subnetwork; a changed GSE or SMV
// address reads also the IED section of the project once, for the IEDs subscribing the control block.
describe('the reads of the report of an IID changing an address value of a connection the project holds', () => {
	const testCases: SclTest.TestCases<ReadsCase> = {
		'the report of P1 s IID addressing P1 10.0.0.9 → exactly two more reads than the base under both counters':
			{
				sourceXml: iidAddressed10009,
				targetXml: projectNorth,
				// the base's 17 and 144, then the connection and its subnetwork
				expected: { own: 19, document: 146 },
			},
		'the report of P1 s IID giving GCB1 another MAC address → exactly four more reads than the base under both counters':
			{
				sourceXml: iidGcb1OnAnotherMac,
				targetXml: projectNorth,
				// the base's 17 and 144, the connection and its subnetwork, then the IED section's two reads
				expected: { own: 21, document: 148 },
			},
		'the report of P1 s IID giving MSVCB1 another APPID → exactly four more reads than the base under both counters':
			{
				sourceXml: iidMsvcb1OnAnotherAppid,
				targetXml: projectNorth,
				// the base's 17 and 144, the connection and its subnetwork, then the IED section's two reads
				expected: { own: 21, document: 148 },
			},
	}

	async function act({ project, target, testCase }: SclTest.ActParams<ReadsCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const update = await iidUpdateOfP1({ project, target, sourceXml: testCase.sourceXml })
		const { reads } = await countedReport({ target, update })
		expect(reads).toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// The apply never reads the IEDs subscribing a control block: an accepted GSE address reads as an accepted IP does.
describe('the reads of the apply of an IID changing an address value of a connection the project holds', () => {
	const testCases: SclTest.TestCases<AppliesCase> = {
		'applying P1 s IID giving GCB1 another MAC address and P1 s IID addressing P1 10.0.0.9, each group accepted → the two applies read the same number of records under both counters':
			{
				sourceXml: iidGcb1OnAnotherMac,
				otherSourceXml: iidAddressed10009,
				targetXml: projectNorth,
				projectXml: projectNorth,
			},
	}

	async function act({ project, testCase }: SclTest.ActParams<AppliesCase>): Promise<void> {
		const first = await project.importFile(
			new File([testCase.projectXml], 'North.scd', { type: 'text/xml' }),
		)
		const second = await project.importFile(
			new File([testCase.projectXml], 'North-copy.scd', { type: 'text/xml' }),
		)
		const target = await project.openDocument(first.documentId)
		const otherTarget = await project.openDocument(second.documentId)
		const update = await iidUpdateOfP1({ project, target, sourceXml: testCase.sourceXml })
		const other = await iidUpdateOfP1({
			project,
			target: otherTarget,
			sourceXml: testCase.otherSourceXml,
		})
		const { report } = await countedReport({ target, update })
		const { report: otherReport } = await countedReport({ target: otherTarget, update: other })
		const reads = await countedApply({ target, update, report })
		const otherReads = await countedApply({
			target: otherTarget,
			update: other,
			report: otherReport,
		})
		expect(reads).toEqual(otherReads)
	}

	runSclTestCases.withoutExport({ testCases, act })
})
