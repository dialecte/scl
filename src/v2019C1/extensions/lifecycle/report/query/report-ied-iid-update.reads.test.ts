import iidGainingPtoc2 from '../../update/transaction/fixtures/iid-update/iid-p1-gaining-ptoc2.xml?raw'
import iidOfAnotherUuid from '../../update/transaction/fixtures/iid-update/iid-p1-of-another-uuid.xml?raw'
import iidOwnerSouthDataflow from '../../update/transaction/fixtures/iid-update/iid-p1-owner-south-dataflow.xml?raw'
import iidWithoutOwner from '../../update/transaction/fixtures/iid-update/iid-p1-without-owner.xml?raw'
import projectNorth from '../../update/transaction/fixtures/iid-update/project-north-with-p1-sending-ptoc1-op-to-sub1.xml?raw'

import { describe, expect } from 'vitest'

import {
	importSource,
	onlyIed,
} from '@/v2019C1/extensions/lifecycle/apply/ied-placement-test-steps'
import { readIcdForkWarnings } from '@/v2019C1/extensions/lifecycle/layers/ied/icd-fork-warnings'
import { checkIedScenario } from '@/v2019C1/extensions/lifecycle/layers/ied/resolve-ied-instance'
import { runSclTestCases } from '@/v2019C1/test'
import { countDocumentQueryReads, countQueryReads } from '@/v2019C1/test/count-query-reads'

import type { Config, Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'
import type * as Core from '@dialecte/core'

const P1: Scl.Ref<'IED'> = { tagName: 'IED', id: 'p1' }

type ReadCounts = { own: number; document: number }

type ReadsCase = SclTest.BaseXmlTestCase & {
	expected: { project: ReadCounts; source: ReadCounts }
}

/** Both queries counted, the IID imported under an IID's name, and its IED. */
type Counted = {
	project: CountedQuery
	source: CountedQuery
	ref: Scl.Ref<'IED'>
}

type CountedQuery = { query: Core.Query<Config>; counts: () => ReadCounts }

// The check reads the named IED once, the project by the file IED's uuid once when the uuids differ, the source IED's
// device once then. `own` counts the query's own methods, `document` those and the calls of its `any`.
describe('the reads of the check of an IID update', () => {
	const testCases: SclTest.TestCases<ReadsCase> = {
		'the check, both carrying one uuid → the named IED once, the source IED s name and uuid once': {
			sourceXml: iidGainingPtoc2,
			targetXml: projectNorth,
			expected: { project: { own: 1, document: 2 }, source: { own: 1, document: 1 } },
		},
		'the check, another IED uuid → the named IED and the project by uuid once each, the source IED s device once':
			{
				sourceXml: iidOfAnotherUuid,
				targetXml: projectNorth,
				expected: { project: { own: 1, document: 3 }, source: { own: 2, document: 2 } },
			},
	}

	async function act(params: SclTest.ActParams<ReadsCase>): Promise<void> {
		const { project, source, ref } = await countedQueries(params)
		await checkIedScenario(project.query, {
			sourceQuery: source.query,
			iedRef: ref,
			scenario: 'fork',
			fileType: 'IID',
			targetInstance: P1,
			operation: 'report (ied)',
		})
		expect({ project: project.counts(), source: source.counts() }).toEqual(params.testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// The warnings read the IID's IED once, shared by the minimum file and the ownership, the project's Header once, each
// IED's entries once, P1's owner only when the IID names one, the Header id only when that owner is compared.
describe('the reads of the warnings of an IID update', () => {
	const testCases: SclTest.TestCases<ReadsCase> = {
		'the warnings, the IID naming no owner → the IID s IED once, no owner nor Header id read': {
			sourceXml: iidWithoutOwner,
			targetXml: projectNorth,
			expected: { project: { own: 2, document: 2 }, source: { own: 3, document: 3 } },
		},
		'the warnings, the IID naming the owner South → the IID s IED once, P1 s owner and the Header id once each':
			{
				sourceXml: iidOwnerSouthDataflow,
				targetXml: projectNorth,
				expected: { project: { own: 4, document: 4 }, source: { own: 3, document: 3 } },
			},
	}

	async function act(params: SclTest.ActParams<ReadsCase>): Promise<void> {
		const { project, source } = await countedQueries(params)
		await readIcdForkWarnings(project.query, {
			sourceQuery: source.query,
			instance: P1,
			version: undefined,
			fileType: 'IID',
		})
		expect({ project: project.counts(), source: source.counts() }).toEqual(params.testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

/** The project and the case's IID, each counted from here on. */
async function countedQueries(params: SclTest.ActParams<ReadsCase>): Promise<Counted> {
	const { project, target, testCase } = params
	if (!target) throw new Error('target required')
	const imported = await importSource({ project, xml: testCase.sourceXml, fileName: 'P1.iid' })
	const ref = await onlyIed({ sourceQuery: imported })
	return { project: counted({ query: target.query }), source: counted({ query: imported }), ref }
}

/** A query counted twice: its own reads, and those with the reads of its `any`. */
function counted(params: { query: Core.Query<Config> }): CountedQuery {
	const all = countDocumentQueryReads(params.query)
	const own = countQueryReads(all.query)
	return {
		query: own.query,
		counts: () => ({ own: own.reads.length, document: all.calls().length }),
	}
}
