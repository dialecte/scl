import baseP1 from './fixtures/icd-p1-version-1-kept-with-the-uuids-bay1-p1-names.xml?raw'
import icdVersion2Setting2 from './fixtures/icd-p1-version-2-xcbr1-setting-2.xml?raw'
import projectWestSetting1 from './fixtures/project-west-with-bay1-p1-xcbr1-setting-1-without-lgos2.xml?raw'
import { atSuggestedAction, reportOrFail, templateBaseUpdate } from './ied-template-base-test-steps'

import { describe, expect } from 'vitest'

import { apply } from '@/v2019C1/extensions/lifecycle/apply'
import { runSclTestCases } from '@/v2019C1/test'
import { countDocumentQueryReads } from '@/v2019C1/test/count-query-reads'

import type { ReadsOfTypes } from './ied.template-base-semantic-reads.test.types'
import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'
import type { CountedQueryCall } from '@/v2019C1/test/count-query-reads.types'

const BAY1_P1: Scl.Ref<'IED'> = { tagName: 'IED', id: 'bay1-p1' }

type ReadsCase = SclTest.BaseXmlTestCase & {
	/** How many times the data type templates were selected, on each document of the update. */
	expectedReads: ReadsOfTypes
}

// The types are read once per document by the pairing and taken from it: the base, the source and the project are each
// selected once for the data types, whoever of the entry, the diff or the reconcile needs them.
describe('tx.lifecycle.apply - the data types of an IED update given its base', () => {
	const testCases: SclTest.TestCases<ReadsCase> = {
		'setting 1 to 2 into a project holding the setting at 1 → the types selected once on the base, the source and the project':
			{
				sourceXml: icdVersion2Setting2,
				targetXml: projectWestSetting1,
				expectedReads: { base: 1, source: 1, project: 1 },
			},
	}

	function typeSelects(calls: readonly CountedQueryCall[]): number {
		return calls.filter(function selectsTypes(call) {
			const options = call.args[1] as { collect?: readonly string[] } | undefined
			return (
				call.method === 'findDescendants' &&
				options?.collect?.includes('DataTypeTemplates') === true
			)
		}).length
	}

	async function act(params: SclTest.ActParams<ReadsCase>): Promise<void> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const lifecycle = await templateBaseUpdate({
			project,
			target,
			sourceXml: testCase.sourceXml,
			baseXml: baseP1,
			targetInstance: BAY1_P1,
		})
		const report = await reportOrFail(target.query.lifecycle.report(lifecycle))
		const source = countDocumentQueryReads(lifecycle.sourceQuery)
		const base = countDocumentQueryReads(lifecycle.baseQuery!)
		let project_: CountedQueryCall[] = []
		await target.transaction(async function applyCounted(tx) {
			const counted = countDocumentQueryReads(tx)
			await apply(counted.query, {
				...lifecycle,
				scenario: 'template',
				sourceQuery: source.query,
				baseQuery: base.query,
				report,
				resolution: { decisions: atSuggestedAction(report) },
			})
			project_ = counted.calls()
		})
		expect({
			base: typeSelects(base.calls()),
			source: typeSelects(source.calls()),
			project: typeSelects(project_),
		}).toEqual(testCase.expectedReads)
	}

	runSclTestCases.withoutExport({ testCases, act })
})
