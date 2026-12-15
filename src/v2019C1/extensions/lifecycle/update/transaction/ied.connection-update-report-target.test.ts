import {
	BAY2_P1,
	updateIedGivenReport,
} from './__tests__/connection-update-report-target-test-steps'
import { sourceChoices } from './connection-landings-test-steps'
import icdVersion2GainingAGse from './fixtures/icd-p1-version-2-keeping-the-uuids-ap1-gaining-a-gse-for-gcb1.xml?raw'
import projectWest from './fixtures/project-west-with-p1-placed-as-bay1-p1-and-bay2-p1-an-s-ied-and-a-copy.xml?raw'

import { describe, expect } from 'vitest'

import { importSource } from '@/v2019C1/extensions/lifecycle/apply/ied-placement-test-steps'
import { runSclTestCases } from '@/v2019C1/test'

import type { TargetOptions } from './__tests__/connection-update-report-target-test-steps.types'
import type { LandingChoices } from './connection-landings-test-steps.types'
import type { SclTest } from '@/v2019C1/test'

const BAY1_P1_SOURCE_FILES = '//default:IED[@name="BAY1_P1"]/default:IEDSourceFiles'
// the held IED is at version 1 of the ICD: a written update would record version 2
const UNCHANGED_RECORDS = [
	'//default:IED[@name="BAY1_P1"][@configVersion="1"]',
	`${BAY1_P1_SOURCE_FILES}[count(default:SclFileReference)=1]/default:SclFileReference[@version="1"]`,
]

type TargetCase = SclTest.BaseXmlTestCase & {
	/** The options the report is made with, as choices of the source's connections. */
	made: LandingChoices
	/** The options the update is asked, as choices of the source's connections. */
	asked: LandingChoices
	/** What the report is made with beside the landings. */
	madeFor?: Pick<TargetOptions, 'targetInstance' | 'scenario'>
	/** What the update is asked beside the landings. */
	askedFor?: Pick<TargetOptions, 'targetInstance' | 'scenario'>
	/** The field of the target the report and the update differ in. */
	field: string
}

// A report is given to the update of a held IED with the target it was made for: another one is refused before
// anything is staged, naming the field, as `apply` refuses it.
describe('tx.lifecycle.update.ied - a held IED, given a report made for another target', () => {
	const testCases: SclTest.TestCases<TargetCase> = {
		// version 2 gains a GSE for gcb1 in AP1 on W1, the configVersion changed
		'F3: BAY1_P1 given a report made with no landing, asked with AP1 landed on W1 → refused REPORT_TARGET_MISMATCH connectionLandings, nothing staged, no GSE written, BAY1_P1 unchanged':
			{
				sourceXml: icdVersion2GainingAGse,
				targetXml: projectWest,
				made: {},
				asked: { landedOn: { AP1: 'W1' } },
				field: 'connectionLandings',
				expectedQueries: UNCHANGED_RECORDS,
				unexpectedQueries: ['//default:GSE'],
			},
		// version 2 gains a GSE for gcb1 in AP1 on W1, the configVersion changed
		'F4: BAY1_P1 given a report made with nothing left out, asked with AP1 left out → refused REPORT_TARGET_MISMATCH leftOut, nothing staged, no GSE written, BAY1_P1 unchanged':
			{
				sourceXml: icdVersion2GainingAGse,
				targetXml: projectWest,
				made: {},
				asked: { leftOut: ['AP1'] },
				field: 'leftOut',
				expectedQueries: UNCHANGED_RECORDS,
				unexpectedQueries: ['//default:GSE'],
			},
		// version 2 gains a GSE for gcb1 in AP1 on W1, the configVersion changed
		"F5: BAY1_P1 given a report made for BAY2_P1 (template scenario) → refused REPORT_TARGET_MISMATCH targetInstance, nothing staged, BAY1_P1's IEDSourceFiles unchanged":
			{
				sourceXml: icdVersion2GainingAGse,
				targetXml: projectWest,
				made: {},
				asked: {},
				madeFor: { targetInstance: BAY2_P1, scenario: 'template' },
				field: 'targetInstance',
				expectedQueries: UNCHANGED_RECORDS,
				unexpectedQueries: ['//default:GSE'],
			},
	}

	async function act(params: SclTest.ActParams<TargetCase>): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const sourceQuery = await importSource({ project, xml: testCase.sourceXml, fileName: 'P1.icd' })
		const targetQuery = target.query
		const madeChoices = await sourceChoices({ sourceQuery, targetQuery, choices: testCase.made })
		const askedChoices = await sourceChoices({ sourceQuery, targetQuery, choices: testCase.asked })
		const outcome = await updateIedGivenReport({
			target,
			sourceQuery,
			made: {
				...testCase.madeFor,
				...optionsOf({ choices: testCase.made, resolved: madeChoices }),
			},
			asked: {
				...testCase.askedFor,
				...optionsOf({ choices: testCase.asked, resolved: askedChoices }),
			},
		})
		expect({
			key: outcome.refusal?.key,
			meta: outcome.refusal?.meta,
			staged: outcome.staged,
		}).toEqual({
			key: 'REPORT_TARGET_MISMATCH',
			meta: { field: testCase.field },
			staged: 0,
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

/** The options a choice adds: none when it says nothing, so a report or an update is made with no option at all. */
function optionsOf(params: {
	choices: LandingChoices
	resolved: Awaited<ReturnType<typeof sourceChoices>>
}): Pick<TargetOptions, 'connectionLandings' | 'leftOut'> {
	const { choices, resolved } = params
	return {
		...(choices.landedOn || choices.created
			? { connectionLandings: resolved.connectionLandings }
			: {}),
		...(choices.leftOut || choices.unknownLeftOut ? { leftOut: resolved.leftOut } : {}),
	}
}
