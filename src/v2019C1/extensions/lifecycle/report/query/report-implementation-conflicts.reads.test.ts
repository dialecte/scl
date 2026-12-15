import ptrcWithoutTrMod from '../../update/transaction/fixtures/icd-p3-version-2-ptrc-type-without-tr-mod.xml?raw'
import xcbrRenamedSameContent from '../../update/transaction/fixtures/icd-p3-version-2-xcbr-type-renamed-same-content.xml?raw'
import xcbrWithoutPos from '../../update/transaction/fixtures/icd-p3-version-2-xcbr-type-without-pos.xml?raw'
import projectOneLNode from '../../update/transaction/fixtures/project-north-with-q1-p3-from-version-1-and-one-bound-lnode.xml?raw'
import projectTwentyLNodes from '../../update/transaction/fixtures/project-north-with-q1-p3-from-version-1-and-twenty-bound-lnodes.xml?raw'
import { report } from '../report'

import { describe, expect } from 'vitest'

import { templateBaseUpdate } from '@/v2019C1/extensions/lifecycle/update/transaction/ied-template-base-test-steps'
import { runSclTestCases } from '@/v2019C1/test'
import { countQueryReads } from '@/v2019C1/test/count-query-reads'

import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

const Q1_P3: Scl.Ref<'IED'> = { tagName: 'IED', id: 'q1-p3' }

// The check adds a fixed number of reads to an IED update report, whatever the number of LNodes, and only when the
// update retypes or reclasses a logical node: the project's process section, logical nodes, IED kinds, the logical
// nodes reached and its data types (11 calls), and the new file's data types (2 calls). The counts at base, the report
// before the check existed, are written beside each.
describe('query.lifecycle.report - the reads the specification check adds', () => {
	type TestCase = SclTest.BaseXmlTestCase & {
		/** The query method calls of the one report, on the project and on the new file. */
		expected: { project: number; source: number }
	}

	const testCases: SclTest.TestCases<TestCase> = {
		'one LNode bound to XCBR1, the new file retyping XCBR1 → the base count plus 11 on the project and 2 on the new file':
			{
				// 25 and 28 at base
				sourceXml: xcbrWithoutPos,
				targetXml: projectOneLNode,
				// +3 project, +2 new file: the connection classification of the update (connections and access points of both files, subnetworks of the project)
				expected: { project: 39, source: 32 },
			},
		'twenty LNodes bound across the six logical nodes, the new file retyping XCBR1 → the same counts as for one':
			{
				// 25 and 28 at base
				sourceXml: xcbrWithoutPos,
				targetXml: projectTwentyLNodes,
				// +3 project, +2 new file: the connection classification of the update (connections and access points of both files, subnetworks of the project)
				expected: { project: 39, source: 32 },
			},
		'one LNode bound to XCBR1, the new file retyping PTRC1 and PTRC2 only → the base count plus 8 on the project, nothing more on the new file':
			{
				// 25 and 29 at base: no LNode reaches a retyped logical node, no logical node nor data type read
				sourceXml: ptrcWithoutTrMod,
				targetXml: projectOneLNode,
				// +3 project, +2 new file: the connection classification of the update (connections and access points of both files, subnetworks of the project)
				expected: { project: 36, source: 31 },
			},
		'one LNode bound to XCBR1, the new file renaming its type, same content → two fewer project reads than at base':
			{
				// 25 and 29 at base: nothing retyped, reclassed or read as deleted, so no entry nor input is read
				sourceXml: xcbrRenamedSameContent,
				targetXml: projectOneLNode,
				// +3 project, +2 new file: the connection classification of the update (connections and access points of both files, subnetworks of the project)
				expected: { project: 26, source: 31 },
			},
		'twenty LNodes, the new file renaming the XCBR type, same content → two fewer project reads than at base':
			{
				// 25 and 29 at base: nothing retyped, reclassed or read as deleted, so no entry nor input is read
				sourceXml: xcbrRenamedSameContent,
				targetXml: projectTwentyLNodes,
				// +3 project, +2 new file: the connection classification of the update (connections and access points of both files, subnetworks of the project)
				expected: { project: 26, source: 31 },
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
		const projectReads = countQueryReads(target.query)
		const sourceReads = countQueryReads(lifecycle.sourceQuery)
		await report(projectReads.query, { ...lifecycle, sourceQuery: sourceReads.query })
		expect({ project: projectReads.reads.length, source: sourceReads.reads.length }).toEqual(
			testCase.expected,
		)
	}

	runSclTestCases.withoutExport({ testCases, act })
})
