import baseDs1LgosXcbr from './fixtures/icd-p1-version-1-ds1-holding-the-lgos1-and-xcbr1-entries.xml?raw'
import icdVersion1SettingsAllConf from './fixtures/icd-p1-version-1-gse-settings-all-conf.xml?raw'
import baseP1 from './fixtures/icd-p1-version-1-kept-with-the-uuids-bay1-p1-names.xml?raw'
import icdVersion2Ds1XcbrBeforeLgos from './fixtures/icd-p1-version-2-ds1-listing-the-xcbr1-entry-before-the-lgos1-entry-data-set-conf.xml?raw'
import icdVersion2SettingsConf from './fixtures/icd-p1-version-2-gse-settings-conf-app-id-gcb1-app-id-changed.xml?raw'
import projectWestAppId from './fixtures/project-west-with-bay1-p1-gcb1-app-id-set-by-the-project.xml?raw'
import projectWestSupDs1Lgos from './fixtures/project-west-with-bay1-p1-lgos1-prefixed-sup-ds1-naming-lgos1-before-xcbr1.xml?raw'
import projectWestAsDelivered from './fixtures/project-west-with-bay1-p1-xcbr1-setting-1-without-lgos2.xml?raw'
import { attributeItems } from './ied-not-permitted-test-steps'
import { atSuggestedAction, reportOrFail, templateBaseUpdate } from './ied-template-base-test-steps'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { AttributeItem } from './ied-not-permitted-test-steps.types'
import type { Scl } from '@/v2019C1/config'
import type { Resolution } from '@/v2019C1/extensions/lifecycle/contract.types'
import type { SclTest } from '@/v2019C1/test'

const BAY1_P1: Scl.Ref<'IED'> = { tagName: 'IED', id: 'bay1-p1' }
const GCB1 = '//default:IED[@name="BAY1_P1"]//default:GSEControl[@name="gcb1"]'
const LGOS1 = '//default:IED[@name="BAY1_P1"]//default:LN[@lnClass="LGOS"][@inst="1"]'

type SettingCase = SclTest.BaseXmlTestCase & {
	baseXml: string
	/** The tags whose attributes the case is about. */
	tags: string[]
	resolution?: Resolution
	expectedAttributes: AttributeItem[]
	/** The key the apply is refused with, none: it is made. */
	expectedKey?: string
}

// A setting the system tool may configure (the device file's Services), a node's prefix and a description the project
// and the newer version may both change: given the version the IED was placed from, compared three ways like a value.
describe('tx.lifecycle.apply - a shared attribute compared three ways', () => {
	const testCases: SclTest.TestCases<SettingCase> = {
		'appID Conf, set by the project, version 2 changing it → conflict kept, undecided, the apply refused DECISION_REQUIRED':
			{
				sourceXml: icdVersion2SettingsConf,
				targetXml: projectWestAppId,
				baseXml: baseP1,
				tags: ['GSEControl'],
				expectedKey: 'DECISION_REQUIRED',
				expectedAttributes: [
					{
						tagName: 'GSEControl',
						list: 'kept',
						name: 'appID',
						before: 'gcb1-project',
						after: 'gcb1-v2',
						base: 'gcb1',
						reason: 'changed-on-both-sides',
						undecided: true,
					},
				],
				expectedQueries: [`${GCB1}[@appID="gcb1-project"]`],
			},
		'appID Conf, set by the project, version 2 changing it, the IED taken over → written, taken over':
			{
				sourceXml: icdVersion2SettingsConf,
				targetXml: projectWestAppId,
				baseXml: baseP1,
				tags: ['GSEControl'],
				resolution: { takeOver: [{ element: BAY1_P1 }] },
				expectedAttributes: [
					{
						tagName: 'GSEControl',
						list: 'written',
						name: 'appID',
						before: 'gcb1-project',
						after: 'gcb1-v2',
						base: 'gcb1',
					},
				],
				expectedQueries: [`${GCB1}[@appID="gcb1-v2"]`],
			},
		'appID Conf, set by the project, version 2 leaving the appID → kept as the project change': {
			sourceXml: icdVersion1SettingsAllConf,
			targetXml: projectWestAppId,
			baseXml: baseP1,
			tags: ['GSEControl'],
			expectedAttributes: [
				{
					tagName: 'GSEControl',
					list: 'kept',
					name: 'appID',
					before: 'gcb1-project',
					after: 'gcb1',
					base: 'gcb1',
					reason: 'project-change',
				},
			],
			expectedQueries: [`${GCB1}[@appID="gcb1-project"]`],
		},
		'appID Conf, left as delivered by the project, version 2 changing it → written with the base': {
			sourceXml: icdVersion2SettingsConf,
			targetXml: projectWestAsDelivered,
			baseXml: baseP1,
			tags: ['GSEControl'],
			expectedAttributes: [
				{
					tagName: 'GSEControl',
					list: 'written',
					name: 'appID',
					before: 'gcb1',
					after: 'gcb1-v2',
					base: 'gcb1',
				},
			],
			expectedQueries: [`${GCB1}[@appID="gcb1-v2"]`],
		},
		'LGOS1 prefixed SUP by the project, its data set entry naming it, version 2 listing the entries in another order → the prefix kept on the node and on its entry':
			{
				sourceXml: icdVersion2Ds1XcbrBeforeLgos,
				targetXml: projectWestSupDs1Lgos,
				baseXml: baseDs1LgosXcbr,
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
				expectedQueries: [
					`${LGOS1}[@prefix="SUP"]`,
					'//default:IED[@name="BAY1_P1"]//default:DataSet[@name="DS1"]/default:FCDA[@lnClass="LGOS"][@prefix="SUP"]',
				],
			},
	}

	async function act(params: SclTest.ActParams<SettingCase>): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const lifecycle = await templateBaseUpdate({
			project,
			target,
			sourceXml: testCase.sourceXml,
			baseXml: testCase.baseXml,
			targetInstance: BAY1_P1,
		})
		const withResolution = { ...lifecycle, resolution: testCase.resolution ?? {} }
		const report = await reportOrFail(target.query.lifecycle.report(withResolution))
		expect(attributeItems(report, testCase.tags)).toEqual(testCase.expectedAttributes)
		let key: string | undefined
		await target
			.transaction(async function applyTheUpdate(tx) {
				await tx.lifecycle.apply({
					...withResolution,
					report,
					resolution: { ...withResolution.resolution, decisions: atSuggestedAction(report) },
				})
			})
			.catch(function refused(error: unknown) {
				key = toDialecteError(error)?.key
			})
		expect(key).toBe(testCase.expectedKey)
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})
