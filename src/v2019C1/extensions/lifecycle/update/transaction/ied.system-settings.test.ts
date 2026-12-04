import baseP1 from './fixtures/icd-p1-version-1-kept-with-the-uuids-bay1-p1-names.xml?raw'
import icdVersion2AccessPointSettings from './fixtures/icd-p1-version-2-access-point-gse-settings-conf-app-id.xml?raw'
import icdVersion2AppIdFixed from './fixtures/icd-p1-version-2-gcb1-app-id-changed.xml?raw'
import icdVersion2SettingsConf from './fixtures/icd-p1-version-2-gse-settings-conf-app-id-gcb1-app-id-changed.xml?raw'
import icdNamePlateConfigurationValueDiffers from './fixtures/icd-p1-version-2-name-plate-configuration-value-differs.xml?raw'
import icdVersion2ParamRev3 from './fixtures/icd-p1-version-2-name-plate-param-rev-3.xml?raw'
import icdNamePlateProjectRevisionAbove from './fixtures/icd-p1-version-2-name-plate-project-revision-above.xml?raw'
import icdNamePlateSettingDiffers from './fixtures/icd-p1-version-2-name-plate-setting-differs.xml?raw'
import icdNamePlateValuesEqual from './fixtures/icd-p1-version-2-name-plate-values-equal.xml?raw'
import icdNamePlateXcbrWithoutValRev from './fixtures/icd-p1-version-2-name-plate-xcbr-without-val-rev.xml?raw'
import icdVersion2OptFields from './fixtures/icd-p1-version-2-report-settings-conf-opt-fields-rcb1-time-stamp.xml?raw'
import projectWestAppId from './fixtures/project-west-with-bay1-p1-gcb1-app-id-set-by-the-project.xml?raw'
import projectNamePlateConfigurationValueDiffers from './fixtures/project-west-with-bay1-p1-name-plate-configuration-value-differs.xml?raw'
import projectNamePlateProjectRevisionAbove from './fixtures/project-west-with-bay1-p1-name-plate-project-revision-above.xml?raw'
import projectNamePlateSettingDiffers from './fixtures/project-west-with-bay1-p1-name-plate-setting-differs.xml?raw'
import projectNamePlateValuesEqual from './fixtures/project-west-with-bay1-p1-name-plate-values-equal.xml?raw'
import projectNamePlateXcbrWithoutValRev from './fixtures/project-west-with-bay1-p1-name-plate-xcbr-without-val-rev.xml?raw'
import projectWestParamRev1 from './fixtures/project-west-with-bay1-p1-param-rev-1.xml?raw'
import projectWestParamRev10003 from './fixtures/project-west-with-bay1-p1-param-rev-10003.xml?raw'
import projectWestOptFields from './fixtures/project-west-with-bay1-p1-rcb1-opt-fields-seq-num.xml?raw'
import { atSuggestedAction, reportOrFail, templateBaseUpdate } from './ied-template-base-test-steps'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { DiffNode } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'

const BAY1_P1: Scl.Ref<'IED'> = { tagName: 'IED', id: 'bay1-p1' }
const GCB1_UUID = 'b1000000-0000-4000-8000-000000000006'

type SettingsCase = SclTest.BaseXmlTestCase & {
	/** The version the IED was placed from, given as the base; absent: no base. */
	baseXml?: string
	/** What the report keeps, each `<tag> <attribute or text> <reason>`, sorted. */
	expectedKept: string[]
}

// What the report keeps of the project's, read from its nodes.
function keptOf(nodes: readonly DiffNode[]): string[] {
	return nodes.flatMap((node) => [
		...(node.keptAttributeChanges ?? []).map(
			(kept) => `${node.instanceRef?.tagName ?? node.tagName} ${kept.name} ${kept.reason}`,
		),
		...(node.keptTextChange ? [`${node.tagName} text ${node.keptTextChange.reason}`] : []),
		...keptOf(node.children),
	])
}

// What the report lists taken over.
function takenOverOf(nodes: readonly DiffNode[]): string[] {
	return nodes.flatMap((node) => [
		...(node.takenOver ? [node.tagName] : []),
		...takenOverOf(node.children),
	])
}

/** The update of BAY1_P1, report then apply, the take-over named or not: what the report keeps and takes over. */
async function updateAndRead(
	params: SclTest.ActParams<SettingsCase> & { takesOverGcb1: boolean },
): Promise<{ kept: string[]; takenOver: string[] }> {
	const { project, target, testCase, takesOverGcb1 } = params
	if (!target) throw new Error('target required')
	const lifecycle = await templateBaseUpdate({
		project,
		target,
		sourceXml: testCase.sourceXml,
		baseXml: testCase.baseXml,
		targetInstance: BAY1_P1,
	})
	const [gcb1] = takesOverGcb1
		? await target.query.findByAttributes({
				tagName: 'GSEControl',
				attributes: { uuid: GCB1_UUID },
			})
		: []
	const takeOver = gcb1 ? [{ element: { tagName: 'GSEControl', id: gcb1.id } } as const] : undefined
	const report = await reportOrFail(
		target.query.lifecycle.report({ ...lifecycle, resolution: { takeOver } }),
	)
	await target.transaction(async function applyTheUpdate(tx) {
		await tx.lifecycle.apply({
			...lifecycle,
			report,
			resolution: { decisions: atSuggestedAction(report), takeOver },
		})
	})
	const trees = report.instances.map((instance) => instance.tree)
	return { kept: keptOf(trees).sort(), takenOver: takenOverOf(trees).sort() }
}

async function actSettings(params: SclTest.ActParams<SettingsCase>): Promise<SclTest.ActResult> {
	const { kept, takenOver } = await updateAndRead({ ...params, takesOverGcb1: false })
	expect(kept).toEqual(params.testCase.expectedKept)
	expect(takenOver).toEqual([])
	return { assertOn: 'target' }
}

async function actTakingOverGcb1(
	params: SclTest.ActParams<SettingsCase>,
): Promise<SclTest.ActResult> {
	const { kept, takenOver } = await updateAndRead({ ...params, takesOverGcb1: true })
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
		'the same, version 1 as its base → the project s appID kept, listed system-setting': {
			sourceXml: icdVersion2SettingsConf,
			targetXml: projectWestAppId,
			baseXml: baseP1,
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

// A value the project kept different from the newer version's is a change made in the configuration: the name plate
// revisions of its logical node and of the LN0 rise by 10000 on the newer version's, paramRev
// for a setting (SP), valRev for a configuration value (CF).
describe('tx.lifecycle.apply - a name plate revision raised by a value the project kept different', () => {
	const testCases: SclTest.TestCases<SettingsCase> = {
		'limit (SP) kept 5, version 2 stating 7 → paramRev of XCBR and LN0 10003, valRev as written 3':
			{
				sourceXml: icdNamePlateSettingDiffers,
				targetXml: projectNamePlateSettingDiffers,
				expectedKept: ['Val text settable-value'],
				expectedQueries: [
					'//default:IED[@name="BAY1_P1"]//default:LN0[default:DOI[@name="NamPlt"]/default:DAI[@name="paramRev"][default:Val="10003"]][default:DOI[@name="NamPlt"]/default:DAI[@name="valRev"][default:Val="3"]]',
					'//default:IED[@name="BAY1_P1"]//default:LN[@lnClass="XCBR"][default:DOI[@name="NamPlt"]/default:DAI[@name="paramRev"][default:Val="10003"]][default:DOI[@name="NamPlt"]/default:DAI[@name="valRev"][default:Val="3"]]',
					'//default:IED[@name="BAY1_P1"]//default:DOI[@name="Pos"]/default:DAI[@name="limit"][default:Val="5"]',
					'//default:IED[@name="BAY1_P1"]//default:DOI[@name="Pos"]/default:DAI[@name="setting"][default:Val="1"]',
				],
			},
		'setting (CF) kept 1, version 2 stating 2 → valRev of XCBR and LN0 10003, paramRev as written 3':
			{
				sourceXml: icdNamePlateConfigurationValueDiffers,
				targetXml: projectNamePlateConfigurationValueDiffers,
				expectedKept: ['Val text settable-value'],
				expectedQueries: [
					'//default:IED[@name="BAY1_P1"]//default:LN0[default:DOI[@name="NamPlt"]/default:DAI[@name="paramRev"][default:Val="3"]][default:DOI[@name="NamPlt"]/default:DAI[@name="valRev"][default:Val="10003"]]',
					'//default:IED[@name="BAY1_P1"]//default:LN[@lnClass="XCBR"][default:DOI[@name="NamPlt"]/default:DAI[@name="paramRev"][default:Val="3"]][default:DOI[@name="NamPlt"]/default:DAI[@name="valRev"][default:Val="10003"]]',
					'//default:IED[@name="BAY1_P1"]//default:DOI[@name="Pos"]/default:DAI[@name="limit"][default:Val="5"]',
					'//default:IED[@name="BAY1_P1"]//default:DOI[@name="Pos"]/default:DAI[@name="setting"][default:Val="1"]',
				],
			},
		'paramRev 20000 above the newer version s 3, limit kept → 20000 stays on XCBR and LN0, valRev as written 3':
			{
				sourceXml: icdNamePlateProjectRevisionAbove,
				targetXml: projectNamePlateProjectRevisionAbove,
				expectedKept: [
					'Val text revision-only-rises',
					'Val text revision-only-rises',
					'Val text settable-value',
				],
				expectedQueries: [
					'//default:IED[@name="BAY1_P1"]//default:LN0[default:DOI[@name="NamPlt"]/default:DAI[@name="paramRev"][default:Val="20000"]][default:DOI[@name="NamPlt"]/default:DAI[@name="valRev"][default:Val="3"]]',
					'//default:IED[@name="BAY1_P1"]//default:LN[@lnClass="XCBR"][default:DOI[@name="NamPlt"]/default:DAI[@name="paramRev"][default:Val="20000"]][default:DOI[@name="NamPlt"]/default:DAI[@name="valRev"][default:Val="3"]]',
					'//default:IED[@name="BAY1_P1"]//default:DOI[@name="Pos"]/default:DAI[@name="limit"][default:Val="5"]',
					'//default:IED[@name="BAY1_P1"]//default:DOI[@name="Pos"]/default:DAI[@name="setting"][default:Val="1"]',
				],
			},
		'XCBR stating no valRev, setting kept → no valRev created on XCBR, LN0 valRev 10003': {
			sourceXml: icdNamePlateXcbrWithoutValRev,
			targetXml: projectNamePlateXcbrWithoutValRev,
			expectedKept: ['Val text settable-value'],
			expectedQueries: [
				'//default:IED[@name="BAY1_P1"]//default:LN0[default:DOI[@name="NamPlt"]/default:DAI[@name="paramRev"][default:Val="3"]][default:DOI[@name="NamPlt"]/default:DAI[@name="valRev"][default:Val="10003"]]',
				'//default:IED[@name="BAY1_P1"]//default:LN[@lnClass="XCBR"][default:DOI[@name="NamPlt"]/default:DAI[@name="paramRev"][default:Val="3"]][not(default:DOI[@name="NamPlt"]/default:DAI[@name="valRev"])]',
				'//default:IED[@name="BAY1_P1"]//default:DOI[@name="Pos"]/default:DAI[@name="limit"][default:Val="5"]',
				'//default:IED[@name="BAY1_P1"]//default:DOI[@name="Pos"]/default:DAI[@name="setting"][default:Val="1"]',
			],
		},
		'values equal, revisions 1 and version 2 stating 3 → 3 written, no raise': {
			sourceXml: icdNamePlateValuesEqual,
			targetXml: projectNamePlateValuesEqual,
			expectedKept: [],
			expectedQueries: [
				'//default:IED[@name="BAY1_P1"]//default:LN0[default:DOI[@name="NamPlt"]/default:DAI[@name="paramRev"][default:Val="3"]][default:DOI[@name="NamPlt"]/default:DAI[@name="valRev"][default:Val="3"]]',
				'//default:IED[@name="BAY1_P1"]//default:LN[@lnClass="XCBR"][default:DOI[@name="NamPlt"]/default:DAI[@name="paramRev"][default:Val="3"]][default:DOI[@name="NamPlt"]/default:DAI[@name="valRev"][default:Val="3"]]',
				'//default:IED[@name="BAY1_P1"]//default:DOI[@name="Pos"]/default:DAI[@name="limit"][default:Val="5"]',
				'//default:IED[@name="BAY1_P1"]//default:DOI[@name="Pos"]/default:DAI[@name="setting"][default:Val="1"]',
			],
		},
	}

	runSclTestCases.withExport({ testCases, act: actSettings })
})
