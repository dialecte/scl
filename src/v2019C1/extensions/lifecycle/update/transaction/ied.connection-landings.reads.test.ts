import { landingOptionsOf } from './__tests__/connection-landing-options-test-steps'
import { reportOfTheUpdate } from './connection-landings-test-steps'
import { BAY1_P1 } from './connection-landings-test-steps.constants'
import icdVersion2GainingAGse from './fixtures/icd-p1-version-2-keeping-the-uuids-ap1-gaining-a-gse-for-gcb1.xml?raw'
import projectWest from './fixtures/project-west-with-p1-placed-as-bay1-p1-and-bay2-p1-an-s-ied-and-a-copy.xml?raw'

import { describe, expect } from 'vitest'

import {
	importSource,
	onlyIed,
	projectRoot,
} from '@/v2019C1/extensions/lifecycle/apply/ied-placement-test-steps'
import { runSclTestCases } from '@/v2019C1/test'
import { countQueryReads } from '@/v2019C1/test/count-query-reads'

import type { LandingChoices } from './connection-landings-test-steps.types'
import type { DecisionMap } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'

// The update of an IED given decisions and no report reads the source a fixed number of times, the options' assert
// adding one read of its own.
describe('tx.lifecycle.update.ied - the source reads of the update of BAY1_P1 from a GSE version', () => {
	type TestCase = SclTest.BaseXmlTestCase & {
		choices: LandingChoices
		expectedReads: number
	}

	const testCases: SclTest.TestCases<TestCase> = {
		'no option, every group accepted → the source read once, passed down to the update': {
			sourceXml: icdVersion2GainingAGse,
			targetXml: projectWest,
			choices: {},
			// the source Communication read once by the update, passed to the assert, the connections and the placement
			expectedReads: 27,
		},
		'AP1 left out → the reads with no option plus the assert s ConnectedAP read': {
			sourceXml: icdVersion2GainingAGse,
			targetXml: projectWest,
			choices: { leftOut: ['AP1'] },
			// the reads with no option, 27, then the assert's ConnectedAP read
			expectedReads: 28,
		},
	}

	async function act({ project, target, testCase }: SclTest.ActParams<TestCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const source = await importSource({ project, xml: testCase.sourceXml, fileName: 'P1.icd' })
		const options = await landingOptionsOf({
			sourceQuery: source,
			targetQuery: target.query,
			choices: testCase.choices,
		})
		// the groups' ids come from a report made beside the update, not counted
		const report = await reportOfTheUpdate({ target, sourceQuery: source, options })
		const decisions: DecisionMap = new Map(
			report.instances.flatMap((instance) => instance.groups).map((group) => [group.id, 'accept']),
		)
		const iedRef = await onlyIed({ sourceQuery: source })
		const anchor = await projectRoot(target.query)
		const counted = countQueryReads(source)
		await target.transaction(async function updateTheIed(tx) {
			await tx.lifecycle.update.ied({
				sourceQuery: counted.query,
				iedRef,
				anchor,
				fileType: 'ICD',
				targetInstance: BAY1_P1,
				decisions,
				...options,
			})
		})
		expect(counted.reads.length).toBe(testCase.expectedReads)
	}

	runSclTestCases.withoutExport({ testCases, act })
})
