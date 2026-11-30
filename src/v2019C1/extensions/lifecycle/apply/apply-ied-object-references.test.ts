import icdReadingItsOwnBlock from './fixtures/icd-p1-reading-its-own-block-by-object-references.xml?raw'
import projectHoldingTemplate from './fixtures/project-holding-an-ied-template-reading-its-own-breaker.xml?raw'
import { importSource, onlyIed, projectRoot } from './ied-placement-test-steps'

import { describe } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { SclTest } from '@/v2019C1/test'

// A first placement names the IED of an ICD (TEMPLATE) by numbering it or by the name chosen: the object reference values
// of the placed IED name it by its new name; those of another IED still named TEMPLATE name that one and stay.
describe('tx.lifecycle.apply - the object reference values of an IED placed from an ICD', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		'the ICD placed into a project holding an IED TEMPLATE, numbered TEMPLATE_1 → its absolute values name TEMPLATE_1, the relative one and the project IED values stay':
			{
				sourceXml: icdReadingItsOwnBlock,
				targetXml: projectHoldingTemplate,
				expectedQueries: [
					'//default:IED[@name="TEMPLATE_1"]//default:DAI[@name="setSrcRef"]/default:Val[.="TEMPLATE_1LD0/Q0XCBR1.Pos.stVal"]',
					'//default:IED[@name="TEMPLATE_1"]//default:DAI[@name="setSrcCB"]/default:Val[.="@LD0/LLN0.gcb1"]',
					'//default:IED[@name="TEMPLATE"]//default:DAI[@name="setSrcRef"]/default:Val[.="TEMPLATELD0/Q0XCBR1.Pos.stVal"]',
				],
			},
	}

	async function act({
		project,
		target,
		testCase,
	}: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		const sourceQuery = await importSource({ project, xml: testCase.sourceXml, fileName: 'P1.icd' })
		const lifecycle = {
			verb: 'ied',
			sourceQuery,
			ref: await onlyIed({ sourceQuery }),
			anchor: await projectRoot(target.query),
		} as const
		const report = await target.query.lifecycle.report(lifecycle)
		const [iedGroup] = report.instances.flatMap((instance) => instance.groups)
		if (!iedGroup) throw new Error('the report lists no IED group')
		await target.transaction(async function placeIed(tx) {
			await tx.lifecycle.apply({
				...lifecycle,
				report,
				resolution: { decisions: new Map([[iedGroup.id, { action: 'accept' }]]) },
			})
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})
