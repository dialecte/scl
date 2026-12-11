import baseP1 from './fixtures/icd-p1-version-1-kept-with-the-uuids-bay1-p1-names.xml?raw'
import icdVersion2AccessPointSettings from './fixtures/icd-p1-version-2-access-point-gse-settings-conf-app-id.xml?raw'
import icdVersion2AccessPointConfLdName from './fixtures/icd-p1-version-2-access-point-offering-conf-ld-name.xml?raw'
import icdVersion2AppIdFixed from './fixtures/icd-p1-version-2-gcb1-app-id-changed.xml?raw'
import icdVersion2SettingsConf from './fixtures/icd-p1-version-2-gse-settings-conf-app-id-gcb1-app-id-changed.xml?raw'
import icdVersion2SettingsDyn from './fixtures/icd-p1-version-2-gse-settings-dyn-app-id-gcb1-app-id-changed.xml?raw'
import icdVersion2ParamRev3 from './fixtures/icd-p1-version-2-name-plate-param-rev-3.xml?raw'
import icdVersion2OptFields from './fixtures/icd-p1-version-2-report-settings-conf-opt-fields-rcb1-time-stamp.xml?raw'
import projectWestAppId from './fixtures/project-west-with-bay1-p1-gcb1-app-id-set-by-the-project.xml?raw'
import projectWestNamingLogicalDevice from './fixtures/project-west-with-bay1-p1-naming-its-logical-device.xml?raw'
import projectWestParamRev1 from './fixtures/project-west-with-bay1-p1-param-rev-1.xml?raw'
import projectWestParamRev10003 from './fixtures/project-west-with-bay1-p1-param-rev-10003.xml?raw'
import projectWestOptFields from './fixtures/project-west-with-bay1-p1-rcb1-opt-fields-seq-num.xml?raw'
import { updateAndRead } from './ied.system-settings.test-helpers'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { SettingsCase } from './ied.system-settings.test-cases.types'
import type { SclTest } from '@/v2019C1/test'

async function actSettings(params: SclTest.ActParams<SettingsCase>): Promise<SclTest.ActResult> {
	const { kept, takenOver } = await updateAndRead(params)
	expect(kept).toEqual(params.testCase.expectedKept)
	expect(takenOver).toEqual([])
	return { assertOn: 'target' }
}

async function actTakingOverGcb1(
	params: SclTest.ActParams<SettingsCase>,
): Promise<SclTest.ActResult> {
	const { kept, takenOver } = await updateAndRead({ ...params, takesOver: 'gcb1' })
	expect(kept).toEqual(params.testCase.expectedKept)
	expect(takenOver).toEqual(['GSEControl'])
	return { assertOn: 'target' }
}

const GCB1_APP_ID_PROJECT =
	'//default:IED[@name="BAY1_P1"]//default:GSEControl[@name="gcb1"][@appID="gcb1-project"]'
const GCB1_APP_ID_V2 =
	'//default:IED[@name="BAY1_P1"]//default:GSEControl[@name="gcb1"][@appID="gcb1-v2"]'

// A control block attribute the device's Services let the system tool configure is the project's to keep: the report
// lists the newer version's as kept, the apply leaves the project's. Without Services every setting is fixed, the
// newer version's is written. The device is the same given the version the IED was placed from.
describe('tx.lifecycle.apply - a control block setting the device lets the system tool configure', () => {
	const testCases: SclTest.TestCases<SettingsCase> = {
		'GSESettings appID Conf, gcb1 holding the project s appID, version 2 changing it → the project s appID kept, listed system-setting':
			{
				sourceXml: icdVersion2SettingsConf,
				targetXml: projectWestAppId,
				expectedKept: ['GSEControl appID system-setting'],
				expectedQueries: [GCB1_APP_ID_PROJECT],
				unexpectedQueries: [GCB1_APP_ID_V2],
			},
		'GSESettings appID Dyn, which includes Conf, version 2 changing gcb1 s appID → the project s appID kept, listed system-setting':
			{
				sourceXml: icdVersion2SettingsDyn,
				targetXml: projectWestAppId,
				expectedKept: ['GSEControl appID system-setting'],
				expectedQueries: [GCB1_APP_ID_PROJECT],
				unexpectedQueries: [GCB1_APP_ID_V2],
			},
		'the setting given by the access point, version 2 changing gcb1 s appID → the project s appID kept':
			{
				sourceXml: icdVersion2AccessPointSettings,
				targetXml: projectWestAppId,
				expectedKept: ['GSEControl appID system-setting'],
				expectedQueries: [GCB1_APP_ID_PROJECT],
				unexpectedQueries: [GCB1_APP_ID_V2],
			},
		'ReportSettings optFields Conf, rcb1 holding seqNum, version 2 stating timeStamp → the project s optional fields kept, each listed system-setting':
			{
				sourceXml: icdVersion2OptFields,
				targetXml: projectWestOptFields,
				expectedKept: ['OptFields seqNum system-setting', 'OptFields timeStamp system-setting'],
				expectedQueries: [
					'//default:IED[@name="BAY1_P1"]//default:ReportControl[@name="rcb1"]/default:OptFields[@seqNum="true"][not(@timeStamp)]',
				],
			},
		'no Services, version 2 changing gcb1 s appID → version 2 s appID written, nothing kept': {
			sourceXml: icdVersion2AppIdFixed,
			targetXml: projectWestAppId,
			expectedKept: [],
			expectedQueries: [GCB1_APP_ID_V2],
			unexpectedQueries: [GCB1_APP_ID_PROJECT],
		},
		'no Services, version 1 as its base → version 2 s appID written, nothing kept': {
			sourceXml: icdVersion2AppIdFixed,
			targetXml: projectWestAppId,
			baseXml: baseP1,
			expectedKept: [],
			expectedQueries: [GCB1_APP_ID_V2],
			unexpectedQueries: [GCB1_APP_ID_PROJECT],
		},
	}

	runSclTestCases.withExport({ testCases, act: actSettings })
})

// A consumer takes the newer version's value over with `resolution.takeOver`: listed as a change, written.
describe('tx.lifecycle.apply - a control block setting kept, taken over by the consumer', () => {
	const testCases: SclTest.TestCases<SettingsCase> = {
		'GSESettings appID Conf, a take-over naming gcb1 → version 2 s appID written, listed taken over':
			{
				sourceXml: icdVersion2SettingsConf,
				targetXml: projectWestAppId,
				expectedKept: [],
				expectedQueries: [GCB1_APP_ID_V2],
				unexpectedQueries: [GCB1_APP_ID_PROJECT],
			},
	}

	runSclTestCases.withExport({ testCases, act: actTakingOverGcb1 })
})

// A name plate revision counts what changed, so it only rises: the project's, higher than the newer version's, stays.
describe('tx.lifecycle.apply - a name plate revision the newer version states', () => {
	const testCases: SclTest.TestCases<SettingsCase> = {
		'BAY1_P1 stating paramRev 10003, version 2 stating 3 → 10003 kept, listed revision-only-rises':
			{
				sourceXml: icdVersion2ParamRev3,
				targetXml: projectWestParamRev10003,
				expectedKept: ['Val text revision-only-rises'],
				expectedQueries: [
					'//default:IED[@name="BAY1_P1"]//default:DOI[@name="NamPlt"]/default:DAI[@name="paramRev"][default:Val="10003"]',
				],
			},
		'BAY1_P1 stating paramRev 1, version 2 stating 3 → 3 written': {
			sourceXml: icdVersion2ParamRev3,
			targetXml: projectWestParamRev1,
			expectedKept: [],
			expectedQueries: [
				'//default:IED[@name="BAY1_P1"]//default:DOI[@name="NamPlt"]/default:DAI[@name="paramRev"][default:Val="3"]',
			],
		},
	}

	runSclTestCases.withExport({ testCases, act: actSettings })
})

// The right to name the logical devices is the IED's: the Services of an access point holding ConfLdName do not keep
// the project's ldName.
describe('tx.lifecycle.apply - who names the logical devices of an updated IED', () => {
	const testCases: SclTest.TestCases<SettingsCase> = {
		'ConfLdName in the Services of an access point, BAY1_P1 naming LD0 WestBay1Prot → the name follows version 2, none':
			{
				sourceXml: icdVersion2AccessPointConfLdName,
				targetXml: projectWestNamingLogicalDevice,
				expectedKept: ['Val text settable-value'],
				expectedQueries: ['//default:IED[@name="BAY1_P1"]//default:LDevice[@inst="LD0"]'],
				unexpectedQueries: ['//default:IED[@name="BAY1_P1"]//default:LDevice[@ldName]'],
			},
	}

	runSclTestCases.withExport({ testCases, act: actSettings })
})

// Given the version the IED was placed from, a setting both the project and the newer version changed is a conflict: kept
// when the consumer keeps the project's, otherwise the apply is refused.
describe('tx.lifecycle.apply - a control block setting both sides changed, kept by the consumer', () => {
	const testCases: SclTest.TestCases<SettingsCase> = {
		'the same, version 1 as its base, the appID kept by the consumer → the project s appID kept, listed as a conflict':
			{
				sourceXml: icdVersion2SettingsConf,
				targetXml: projectWestAppId,
				baseXml: baseP1,
				expectedKept: ['GSEControl appID changed-on-both-sides'],
				expectedQueries: [GCB1_APP_ID_PROJECT],
				unexpectedQueries: [GCB1_APP_ID_V2],
			},
	}

	async function actKeeping(params: SclTest.ActParams<SettingsCase>): Promise<SclTest.ActResult> {
		const { kept } = await updateAndRead({ ...params, keeps: 'gcb1' })
		expect(kept).toEqual(params.testCase.expectedKept)
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act: actKeeping })
})
