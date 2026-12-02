import baseP1 from './fixtures/icd-p1-version-1-kept-with-the-uuids-bay1-p1-names.xml?raw'
import icdVersion2 from './fixtures/icd-p1-version-2-gaining-ptoc-ggio-and-lgos-2-dropping-ptrc.xml?raw'
import baseP2 from './fixtures/icd-p2-version-1-another-device.xml?raw'
import projectWest from './fixtures/project-west-with-p1-placed-as-bay1-p1-and-bay2-p1-an-s-ied-and-a-copy.xml?raw'
import { reportOrFail, templateBaseUpdate } from './ied-template-base-test-steps'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

const BAY1_P1: Scl.Ref<'IED'> = { tagName: 'IED', id: 'bay1-p1' }

type BaseCase = SclTest.BaseXmlTestCase & { baseXml: string }

// BAY1_P1 was placed from version 1 of device P1; the version given as its base names another device (P2): a wrong
// base never decides anything.
describe('query.lifecycle.report - an IED update given a base of another device', () => {
	const testCases: SclTest.TestCases<BaseCase> = {
		'version 2 of P1, a base of device P2 → refused REVISION_BASE_OTHER_FILE, reason template-base':
			{
				// version 2 and the base hold no file uuid (2007B4): the devices tell them apart, P1 against P2
				sourceXml: icdVersion2,
				targetXml: projectWest,
				baseXml: baseP2,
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
					reason: (refusal?.meta as { reason?: string } | undefined)?.reason,
				}
			},
		)
		expect(outcome).toEqual({ key: 'REVISION_BASE_OTHER_FILE', reason: 'template-base' })
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// The version it was placed from: the report is made, told from which version it compares.
describe('query.lifecycle.report - an IED update given a base of the same device', () => {
	const testCases: SclTest.TestCases<BaseCase> = {
		'version 2 of P1, version 1 of P1 as its base → the report is made, BAY1_P1 started from': {
			// version 2 holds no uuid: BAY1_P1 is found from the IED the update starts from
			sourceXml: icdVersion2,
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
		const report = await reportOrFail(target.query.lifecycle.report(lifecycle))
		expect(report.instances.map((instance) => instance.correlation)).toEqual(['started-from'])
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// The recipe reads the base as the report does: the same refusal, nothing staged.
describe('tx.lifecycle.update.ied - an IED update given a base of another device', () => {
	const testCases: SclTest.TestCases<BaseCase> = {
		'version 2 of P1, a base of device P2 → refused REVISION_BASE_OTHER_FILE, reason template-base, nothing staged':
			{
				sourceXml: icdVersion2,
				targetXml: projectWest,
				baseXml: baseP2,
				// the base names device P2; version 2 drops PTRC1 and gains PTOC1, none of it written
				expectedQueries: [
					'//default:IED[@name="BAY1_P1"]//default:LN[@lnClass="PTRC"][@uuid="b1000000-0000-4000-8000-000000000008"]',
				],
				unexpectedQueries: ['//default:IED[@name="BAY1_P1"]//default:LN[@lnClass="PTOC"]'],
			},
	}

	async function act(params: SclTest.ActParams<BaseCase>): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const { sourceQuery, ref, anchor, targetInstance, baseQuery } = await templateBaseUpdate({
			project,
			target,
			sourceXml: testCase.sourceXml,
			baseXml: testCase.baseXml,
			targetInstance: BAY1_P1,
		})
		let outcome: object = {}
		let staged: readonly unknown[] = []
		await target.transaction(async function updateTheIed(tx) {
			outcome = await tx.lifecycle.update
				.ied({ sourceQuery, iedRef: ref, anchor, fileType: 'ICD', targetInstance, baseQuery })
				.then(
					() => ({}),
					function refusalOf(error: unknown) {
						const refusal = toDialecteError(error)
						return {
							key: refusal?.key,
							reason: (refusal?.meta as { reason?: string } | undefined)?.reason,
						}
					},
				)
			staged = tx.getStagedOperations()
		})
		expect(outcome).toEqual({ key: 'REVISION_BASE_OTHER_FILE', reason: 'template-base' })
		expect(staged).toEqual([])
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})
