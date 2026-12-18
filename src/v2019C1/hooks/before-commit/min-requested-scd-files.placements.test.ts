import iidWithMinRequested from '../../extensions/lifecycle/apply/fixtures/iid-p1-with-its-min-requested-scd-file.xml?raw'
import projectEmpty from '../../extensions/lifecycle/apply/fixtures/project-p-empty.xml?raw'

import { describe } from 'vitest'

import {
	importSource,
	onlyIed,
	projectRoot,
} from '@/v2019C1/extensions/lifecycle/apply/ied-placement-test-steps'
import { runSclTestCases } from '@/v2019C1/test'

import type { SclTest } from '@/v2019C1/test'

// An IID of P1 recording the SCD of another project (entry f…07) is forked into the project P (Header uuid b…01): the
// IED placed keeps the entry it came with and no entry is added for the project's file, as before.
describe('tx.lifecycle.instantiate.ied - an IID forked into a project holding a file uuid', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		'P1 forked from its IID: its entry kept, none for the file of the project': {
			sourceXml: iidWithMinRequested,
			targetXml: projectEmpty,
			expectedQueries: [
				'//default:IED[@name="P1"]/default:MinRequestedSCDFiles[count(default:MinRequestedSCDFile)=1]/default:MinRequestedSCDFile[@fileUuid="f0000000-0000-4000-8000-000000000007"]',
				'//default:IED[@name="P1"][not(.//default:MinRequestedSCDFile[@fileUuid="b0000000-0000-4000-8000-000000000001"])]',
			],
		},
	}

	async function act({
		project,
		target,
		testCase,
	}: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		const sourceQuery = await importSource({
			project,
			xml: testCase.sourceXml,
			fileName: 'P1.iid',
		})
		const iedRef = await onlyIed({ sourceQuery })
		const anchor = await projectRoot(target.query)
		await target.transaction(async function placeIid(tx) {
			return tx.lifecycle.instantiate.ied({
				sourceQuery,
				iedRef,
				anchor,
				fileType: 'IID',
				scenario: 'fork',
			})
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})
