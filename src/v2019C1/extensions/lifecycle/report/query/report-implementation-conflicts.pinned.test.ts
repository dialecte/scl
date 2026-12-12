import xcbrRenamedSameContent from '../../update/transaction/fixtures/icd-p3-version-2-xcbr-type-renamed-same-content.xml?raw'
import xcbr1AsXswi1 from '../../update/transaction/fixtures/icd-p3-version-2-xcbr1-as-xswi1.xml?raw'
import projectMappingData from '../../update/transaction/fixtures/project-north-with-q1-p3-from-version-1-its-lnodes-mapping-data-and-sub1.xml?raw'

import { describe, expect } from 'vitest'

import {
	reportOrFail,
	templateBaseUpdate,
} from '@/v2019C1/extensions/lifecycle/update/transaction/ied-template-base-test-steps'
import { runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type {
	DiffReport,
	RemovalSideEffect,
} from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'

const Q1_P3: Scl.Ref<'IED'> = { tagName: 'IED', id: 'q1-p3' }

// Pinned: these hold before the specification check exists, and must hold with it. An update that neither retypes nor
// reclasses a logical node brings no conflict; a logical node of another class replacing the bound one (a file without
// uuids: one removed, one added) releases the LNode instead.
describe('query.lifecycle.report - an IED update that brings no specification conflict', () => {
	type TestCase = SclTest.BaseXmlTestCase & {
		expected: {
			implementationConflicts: DiffReport['implementationConflicts']
			/** The side effects the group removing XCBR1 lists on LNodes; none without such a group. */
			lnodeSideEffects: RemovalSideEffect[]
		}
	}

	const testCases: SclTest.TestCases<TestCase> = {
		'an update whose new file renames the logical node type of a bound XCBR1, same content → no implementationConflicts':
			{
				// an equal type under another id is no type change: nothing retyped
				sourceXml: xcbrRenamedSameContent,
				targetXml: projectMappingData,
				expected: { implementationConflicts: undefined, lnodeSideEffects: [] },
			},
		'a file without uuids whose XCBR1 is now XSWI1, one logical node removed and one added → no specification conflict, the removal group lists the bound LNode cleared':
			{
				// the logical node key holds the class: XCBR1 removed, XSWI1 added; the XCBR1 LNode is released
				sourceXml: xcbr1AsXswi1,
				targetXml: projectMappingData,
				expected: {
					implementationConflicts: undefined,
					lnodeSideEffects: [
						{ element: { tagName: 'LNode', id: 'lnode-xcbr1' }, effect: 'cleared' },
					],
				},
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
		const report = await reportOrFail(target.query.lifecycle.report(lifecycle))
		const removal = report.instances
			.flatMap((instance) => instance.groups)
			.find((group) => group.change === 'removed' && group.primary.instanceRef?.id === 'ln-xcbr1')
		expect({
			implementationConflicts: report.implementationConflicts,
			lnodeSideEffects: (removal?.sideEffects ?? []).filter(
				(sideEffect) => sideEffect.element.tagName === 'LNode',
			),
		}).toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})
