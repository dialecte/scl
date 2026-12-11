import baseP1 from './fixtures/icd-p1-version-1-kept-with-the-uuids-bay1-p1-names.xml?raw'
import icdVersion2Header2 from './fixtures/icd-p1-version-2-xcbr1-setting-2-header-version-2.xml?raw'
import projectWestSetting1 from './fixtures/project-west-with-bay1-p1-xcbr1-setting-1-without-lgos2.xml?raw'
import { atSuggestedAction, reportOrFail, templateBaseUpdate } from './ied-template-base-test-steps'

import { describe } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { TemplateBaseUpdateParams } from './ied-template-base-test-steps.types'
import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

const BAY1_P1: Scl.Ref<'IED'> = { tagName: 'IED', id: 'bay1-p1' }
const SOURCE_FILES = '//default:IED[@name="BAY1_P1"]/default:IEDSourceFiles'

type HistoryCase = SclTest.BaseXmlTestCase & {
	/** The version the IED was placed from, given to the first update, none: no base. */
	baseXml?: string | undefined
}

// The source files of an IED are the history of its imports, latest last: after version 2 and then version 1 again
// (a revert), the last reference names version 1, the file the IED holds, with or without a base.
describe('tx.lifecycle.apply - an IED updated to version 2 and back to version 1', () => {
	const testCases: SclTest.TestCases<HistoryCase> = {
		'given version 1 as the base of the first update → version 1 recorded last, two references': {
			sourceXml: icdVersion2Header2,
			targetXml: projectWestSetting1,
			baseXml: baseP1,
			expectedQueries: [
				`${SOURCE_FILES}[count(default:SclFileReference)=2]/default:SclFileReference[last()][@version="1"][@revision="A"]`,
			],
		},
		'given no base → version 1 recorded last, two references': {
			sourceXml: icdVersion2Header2,
			targetXml: projectWestSetting1,
			expectedQueries: [
				`${SOURCE_FILES}[count(default:SclFileReference)=2]/default:SclFileReference[last()][@version="1"][@revision="A"]`,
			],
		},
	}

	/** Update the IED from a file: its report, then the apply of it at its suggested actions. */
	async function updateTo(params: TemplateBaseUpdateParams): Promise<void> {
		const { target } = params
		const lifecycle = await templateBaseUpdate(params)
		const report = await reportOrFail(target.query.lifecycle.report(lifecycle))
		await target.transaction(async function applyTheUpdate(tx) {
			await tx.lifecycle.apply({
				...lifecycle,
				report,
				resolution: { decisions: atSuggestedAction(report) },
			})
		})
	}

	async function act(params: SclTest.ActParams<HistoryCase>): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const common = { project, target, targetInstance: BAY1_P1 }
		await updateTo({ ...common, sourceXml: testCase.sourceXml, baseXml: testCase.baseXml })
		await updateTo({ ...common, sourceXml: baseP1, baseXml: undefined })
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})
