import baseP1ConfLns from './fixtures/icd-p1-version-1-conf-lns-fix-prefix.xml?raw'
import baseP1 from './fixtures/icd-p1-version-1-kept-with-the-uuids-bay1-p1-names.xml?raw'
import icdVersion2Lgos1BehConfLns from './fixtures/icd-p1-version-2-lgos1-gaining-a-beh-value-conf-lns-fix-prefix.xml?raw'
import icdVersion2Lgos1Beh from './fixtures/icd-p1-version-2-lgos1-gaining-a-beh-value.xml?raw'
import projectWestPrefixedConfLns from './fixtures/project-west-with-bay1-p1-lgos1-prefixed-sup-conf-lns-fix-prefix.xml?raw'
import projectWestPrefixed from './fixtures/project-west-with-bay1-p1-lgos1-prefixed-sup.xml?raw'
import projectWestDescribed from './fixtures/project-west-with-bay1-p1-xcbr1-desc-set-by-the-project.xml?raw'
import { attributeItems } from './ied-not-permitted-test-steps'
import { reportOrFail, templateBaseUpdate } from './ied-template-base-test-steps'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { AttributeItem } from './ied-not-permitted-test-steps.types'
import type { Scl } from '@/v2019C1/config'
import type { Resolution } from '@/v2019C1/extensions/lifecycle/contract.types'
import type { SclTest } from '@/v2019C1/test'

const BAY1_P1: Scl.Ref<'IED'> = { tagName: 'IED', id: 'bay1-p1' }

type AttributeCase = SclTest.BaseXmlTestCase & {
	baseXml: string
	/** The tags whose attributes the case is about. */
	tags: string[]
	expectedAttributes: AttributeItem[]
	/** What the consumer asks of the update; default: nothing. */
	resolution?: Resolution
}

// The project set an attribute of a logical node: not permitted when the device's Services fix it (`ConfLNs`), the
// project's own to rename or describe otherwise.
describe('query.lifecycle.report - an attribute the project set on a device part, given the base', () => {
	const testCases: SclTest.TestCases<AttributeCase> = {
		'LGOS1 prefixed SUP by the project, the device file saying nothing of ConfLNs, version 2 leaving it → kept as the project change, not said not permitted':
			{
				sourceXml: icdVersion2Lgos1Beh,
				targetXml: projectWestPrefixed,
				baseXml: baseP1,
				tags: ['LN'],
				expectedAttributes: [
					{
						tagName: 'LN',
						list: 'kept',
						name: 'prefix',
						before: 'SUP',
						reason: 'project-change',
					},
				],
			},
		'LGOS1 prefixed SUP by the project, ConfLNs fixing the prefix → written, said not permitted, no base prefix':
			{
				sourceXml: icdVersion2Lgos1BehConfLns,
				targetXml: projectWestPrefixedConfLns,
				baseXml: baseP1ConfLns,
				tags: ['LN'],
				expectedAttributes: [
					{ tagName: 'LN', list: 'written', name: 'prefix', before: 'SUP', notPermitted: true },
				],
			},
		'LGOS1 prefixed SUP by the project, ConfLNs fixing the prefix, notPermitted decide → kept, waiting for a decision':
			{
				sourceXml: icdVersion2Lgos1BehConfLns,
				targetXml: projectWestPrefixedConfLns,
				baseXml: baseP1ConfLns,
				resolution: { notPermitted: 'decide' },
				tags: ['LN'],
				expectedAttributes: [
					{
						tagName: 'LN',
						list: 'kept',
						name: 'prefix',
						before: 'SUP',
						reason: 'not-permitted',
						undecided: true,
					},
				],
			},
		'LGOS1 prefixed SUP by the project, ConfLNs fixing the prefix, notPermitted decide, the IED kept → kept, decided':
			{
				sourceXml: icdVersion2Lgos1BehConfLns,
				targetXml: projectWestPrefixedConfLns,
				baseXml: baseP1ConfLns,
				resolution: { notPermitted: 'decide', keep: [{ element: BAY1_P1 }] },
				tags: ['LN'],
				expectedAttributes: [
					{
						tagName: 'LN',
						list: 'kept',
						name: 'prefix',
						before: 'SUP',
						reason: 'not-permitted',
					},
				],
			},
		'LGOS1 prefixed SUP by the project, ConfLNs fixing the prefix, notPermitted decide, the IED taken over → written, said not permitted':
			{
				sourceXml: icdVersion2Lgos1BehConfLns,
				targetXml: projectWestPrefixedConfLns,
				baseXml: baseP1ConfLns,
				resolution: { notPermitted: 'decide', takeOver: [{ element: BAY1_P1 }] },
				tags: ['LN'],
				expectedAttributes: [
					{ tagName: 'LN', list: 'written', name: 'prefix', before: 'SUP', notPermitted: true },
				],
			},
		'XCBR1 described by the project, version 2 leaving it → kept as the project change, not said not permitted':
			{
				sourceXml: icdVersion2Lgos1Beh,
				targetXml: projectWestDescribed,
				baseXml: baseP1,
				tags: ['LN'],
				expectedAttributes: [
					{
						tagName: 'LN',
						list: 'kept',
						name: 'desc',
						before: 'the breaker',
						reason: 'project-change',
					},
				],
			},
	}

	async function act(params: SclTest.ActParams<AttributeCase>): Promise<void> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const lifecycle = await templateBaseUpdate({
			project,
			target,
			sourceXml: testCase.sourceXml,
			baseXml: testCase.baseXml,
			targetInstance: BAY1_P1,
		})
		const report = await reportOrFail(
			target.query.lifecycle.report({ ...lifecycle, resolution: testCase.resolution }),
		)
		expect(attributeItems(report, testCase.tags)).toEqual(testCase.expectedAttributes)
	}

	runSclTestCases.withoutExport({ testCases, act })
})
