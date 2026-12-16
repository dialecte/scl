import { everyGroup, iidUpdateOfP1 } from './__tests__/iid-connection-update-test-steps'
import { entriesOf } from './__tests__/project-file-entry-test-steps'
import iidBindingAnInputToX from './fixtures/iid-update/iid-p1-binding-an-input-to-x.xml?raw'
import iidGainingPtoc2 from './fixtures/iid-update/iid-p1-gaining-ptoc2.xml?raw'
import iidRequiringNorthAndAnotherFile from './fixtures/iid-update/iid-p1-requiring-north-and-another-file.xml?raw'
import projectNorthAtRevisionC from './fixtures/iid-update/project-north-at-revision-c-with-p1-requiring-revision-b.xml?raw'
import projectNorth from './fixtures/iid-update/project-north-with-p1-sending-ptoc1-op-to-sub1.xml?raw'
import { reportOrFail } from './ied-template-base-test-steps'

import { describe, expect } from 'vitest'

import { allGroups } from '@/v2019C1/extensions/lifecycle/engine/diff'
import { runSclTestCases } from '@/v2019C1/test'

import type { SclTest } from '@/v2019C1/test'

const NORTH = 'f5000000-0000-4000-8000-000000000101'
const OTHER = 'f0000000-0000-4000-8000-000000000007'
const P1 = '/default:SCL/default:IED[@name="P1"]'

type AcceptedCase = SclTest.BaseXmlTestCase & {
	/** The groups of the report (`<change> <tag>`) and P1's entries after the apply. */
	expected: { groups: string[]; entries: string[] }
}

// An IID of P1 reported, every group accepted and applied: the entries P1 requires as the update leaves them.
describe('tx.lifecycle.apply - P1 s IID applied every group accepted, the files P1 requires', () => {
	const testCases: SclTest.TestCases<AcceptedCase> = {
		'P1 s IID naming North at revision B and the file Other → one group adding the entry for Other, and after apply P1 requiring North at revision B and Other at version 2 revision B':
			{
				// the IID names North at version 1 revision B, as P1 does, and the file Other at version 2 revision B
				sourceXml: iidRequiringNorthAndAnotherFile,
				targetXml: projectNorth,
				expected: {
					groups: ['added MinRequestedSCDFile'],
					entries: [`${NORTH} 1 B`, `${OTHER} 2 B`],
				},
				expectedQueries: [P1],
			},
		'P1 s IID naming North at revision B and binding an input, North at revision C → the input written and P1 requiring North at revision C':
			{
				// the IID names North at revision B and binds an input to X; North is at revision C
				sourceXml: iidBindingAnInputToX,
				targetXml: projectNorthAtRevisionC,
				expected: { groups: ['added Inputs'], entries: [`${NORTH} 1 C`] },
				expectedQueries: [`${P1}//default:ExtRef[@intAddr="FromX"][@iedName="X"]`],
			},
		'P1 s IID naming North at revision B and gaining PTOC2, North at revision C → PTOC2 written, the entry not stamped':
			{
				// the IID names North at revision B and gains PTOC2; North is at revision C
				sourceXml: iidGainingPtoc2,
				targetXml: projectNorthAtRevisionC,
				expected: { groups: ['added LN'], entries: [`${NORTH} 1 B`] },
				expectedQueries: [`${P1}//default:LN[@lnClass="PTOC"][@inst="2"]`],
			},
	}

	async function act(params: SclTest.ActParams<AcceptedCase>): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const update = await iidUpdateOfP1({ project, target, sourceXml: testCase.sourceXml })
		const report = await reportOrFail(target.query.lifecycle.report(update))
		const decisions = everyGroup({ report, decision: 'accept' })
		await target.transaction(async function applyTheUpdate(tx) {
			await tx.lifecycle.apply({ ...update, report, resolution: { decisions } })
		})
		const groups = allGroups(report).map((group) => `${group.change} ${group.primary.tagName}`)
		const entries = await entriesOf({ query: target.query, iedName: 'P1' })
		expect({ groups, entries }).toEqual(testCase.expected)
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})
