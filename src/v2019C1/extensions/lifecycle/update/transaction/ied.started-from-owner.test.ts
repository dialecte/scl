import icdVersion2 from './fixtures/icd-p1-version-2-gaining-ptoc-ggio-and-lgos-2-dropping-ptrc.xml?raw'
import projectWestNamingItsOwner from './fixtures/project-west-with-bay1-p1-naming-its-owner.xml?raw'

import { describe, expect } from 'vitest'

import {
	importSource,
	onlyIed,
	projectRoot,
} from '@/v2019C1/extensions/lifecycle/apply/ied-placement-test-steps'
import { runSclTestCases } from '@/v2019C1/test'

import type { SclTest } from '@/v2019C1/test'

// An IED's owner project is the project's state, never taken from the device file (version 2 of the ICD names none).
describe('tx.lifecycle.update.ied - the owner of an IED updated from a new version of its ICD', () => {
	const testCases: SclTest.TestCases = {
		'BAY1_P1 owned by West, version 2 naming no owner → BAY1_P1 still owned by West, updated': {
			// BAY1_P1 carries owner="West"; version 2's IED carries no owner, configVersion 2
			sourceXml: icdVersion2,
			targetXml: projectWestNamingItsOwner,
			expectedQueries: [
				'/default:SCL/default:IED[@name="BAY1_P1"][@owner="West"][@configVersion="2"]',
			],
		},
	}

	async function act(
		params: SclTest.ActParams<SclTest.BaseXmlTestCase>,
	): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const sourceQuery = await importSource({ project, xml: testCase.sourceXml, fileName: 'P1.icd' })
		const iedRef = await onlyIed({ sourceQuery })
		const anchor = await projectRoot(target.query)
		await target
			.transaction(async function updateTheIed(tx) {
				await tx.lifecycle.update.ied({
					sourceQuery,
					iedRef,
					anchor,
					fileType: 'ICD',
					targetInstance: { tagName: 'IED', id: 'bay1-p1' },
				})
			})
			.catch(function refused(error: unknown): never {
				return expect.fail(`the update was refused: ${String(error)}`)
			})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})
