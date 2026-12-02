import baseP1 from './fixtures/icd-p1-version-1-kept-with-the-uuids-bay1-p1-names.xml?raw'
import icdTwoIeds from './fixtures/icd-p1-version-2-holding-two-ieds.xml?raw'
import projectWest from './fixtures/project-west-with-p1-placed-as-bay1-p1-and-bay2-p1-an-s-ied-and-a-copy.xml?raw'
import { templateBaseUpdate } from './ied-template-base-test-steps'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

const BAY1_P1: Scl.Ref<'IED'> = { tagName: 'IED', id: 'bay1-p1' }

type BaseCase = SclTest.BaseXmlTestCase & { baseXml: string }

// An ICD or an IID carries exactly one IED: a device file holding several is no device file, never read by position.
describe('query.lifecycle.report - an IED update from a device file holding two IEDs', () => {
	const testCases: SclTest.TestCases<BaseCase> = {
		'version 2 holding two IEDs, version 1 as its base → refused DEVICE_FILE_HOLDS_SEVERAL_IEDS naming both':
			{
				sourceXml: icdTwoIeds,
				targetXml: projectWest,
				baseXml: baseP1,
			},
	}

	async function act(params: SclTest.ActParams<BaseCase>): Promise<void> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const lifecycle = await templateBaseUpdate({
			project,
			target,
			sourceXml: testCase.sourceXml,
			baseXml: testCase.baseXml,
			targetInstance: BAY1_P1,
		})
		const outcome = await target.query.lifecycle.report(lifecycle).then(
			() => ({}),
			function refusalOf(error: unknown) {
				const refusal = toDialecteError(error)
				return {
					key: refusal?.key,
					count: (refusal?.meta as { iedNames?: string[] } | undefined)?.iedNames?.length,
				}
			},
		)
		expect(outcome).toEqual({ key: 'DEVICE_FILE_HOLDS_SEVERAL_IEDS', count: 2 })
	}

	runSclTestCases.withoutExport({ testCases, act })
})
