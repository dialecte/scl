import icdVersion2Allowing3 from './fixtures/icd-p1-version-2-gaining-ptoc-ggio-and-lgos-2-dropping-ptrc-allowing-3-lgos.xml?raw'
import icdVersion2 from './fixtures/icd-p1-version-2-gaining-ptoc-ggio-and-lgos-2-dropping-ptrc.xml?raw'
import projectWestReadingItsLgos2 from './fixtures/project-west-with-bay1-p1-reading-its-own-lgos2.xml?raw'

import { describe, expect } from 'vitest'

import {
	importSource,
	onlyIed,
	projectRoot,
} from '@/v2019C1/extensions/lifecycle/apply/ied-placement-test-steps'
import { runSclTestCases } from '@/v2019C1/test'

import type { DiffReport } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'

type RenumberingCase = SclTest.BaseXmlTestCase & { expected: unknown }

// BAY1_P1's LGOS2 is the system tool's (no templateUuid); version 2 gains an LGOS2 of its own. The device file names its
// logical nodes, the system tool chose its number: the project's LGOS takes the next free one, said in the group of the
// LGOS2 version 2 adds.
describe('query.lifecycle.report - a logical node the project made giving way to one of its key a new ICD version adds', () => {
	const testCases: SclTest.TestCases<RenumberingCase> = {
		'BAY1_P1 holding its own LGOS2, version 2 gaining LGOS2 → the added LGOS2 s group lists the project s renumbered LGOS3':
			{
				// version 2 holds LGOS1 and LGOS2; BAY1_P1's LGOS2 (bay1-p1-lgos2) carries no templateUuid
				sourceXml: icdVersion2,
				targetXml: projectWestReadingItsLgos2,
				expected: [
					{
						instance: 'bay1-p1-lgos2',
						change: 'modified',
						attributeChanges: [{ name: 'inst', before: '2', after: '3' }],
					},
				],
			},
	}

	async function act({
		project,
		target,
		testCase,
	}: SclTest.ActParams<RenumberingCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const { report } = await reportOfBay1({ project, target, sourceXml: testCase.sourceXml })
		const renumbered = report.instances
			.flatMap((instance) => instance.groups)
			.flatMap((group) => group.companions.map((node) => ({ group, node })))
			.filter(({ node }) => node.givesWayTo !== undefined)
			.map(({ group, node }) => ({
				instance: node.instanceRef?.id,
				change: node.change,
				attributeChanges: node.attributeChanges,
				inGroupOf: group.primary.sourceRef?.id === node.givesWayTo?.id,
			}))
		expect(renumbered.map(({ inGroupOf, ...line }) => (inGroupOf ? line : undefined))).toEqual(
			testCase.expected,
		)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// Applied, the project's LGOS is LGOS3 and what names it follows; version 2's LGOS2 lands under its own name.
describe('tx.lifecycle.apply - a logical node the project made giving way to one of its key a new ICD version adds', () => {
	const testCases: SclTest.TestCases = {
		'BAY1_P1 holding its own LGOS2 read by its GGIO9, version 2 gaining LGOS2 → the project s LGOS3 read as LGOS3, version 2 s LGOS2 under its own name':
			{
				// BAY1_P1's GGIO9 reads BAY1_P1LD0/LGOS2.Beh.stVal (ObjRef, valImport true); version 2 gains LGOS2
				sourceXml: icdVersion2Allowing3,
				targetXml: projectWestReadingItsLgos2,
				expectedQueries: [
					'//default:IED[@name="BAY1_P1"]//default:LDevice[@inst="LD0"]/default:LN[@lnClass="LGOS"][@inst="3"][@uuid="b1000000-0000-4000-8000-00000000000a"][not(@templateUuid)]',
					'//default:IED[@name="BAY1_P1"]//default:LDevice[@inst="LD0"]/default:LN[@lnClass="LGOS"][@inst="2"][@templateUuid][not(@uuid="b1000000-0000-4000-8000-00000000000a")]',
					'//default:IED[@name="BAY1_P1"]//default:LN[@lnClass="GGIO"][@inst="9"]/default:DOI[@name="InRef1"]/default:DAI[@name="setSrcRef"][default:Val="BAY1_P1LD0/LGOS3.Beh.stVal"]',
				],
			},
	}

	async function act(
		params: SclTest.ActParams<SclTest.BaseXmlTestCase>,
	): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const { report, lifecycle } = await reportOfBay1({
			project,
			target,
			sourceXml: testCase.sourceXml,
		})
		await target.transaction(async function applyTheUpdate(tx) {
			// no group named: each at its suggested action
			await tx.lifecycle.apply({ ...lifecycle, report, resolution: { decisions: new Map() } })
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

/** The update of BAY1_P1 from the case's ICD, imported as P1.icd, and its report; the case fails on a refusal. */
async function reportOfBay1(params: {
	project: SclTest.ActParams<SclTest.BaseXmlTestCase>['project']
	target: NonNullable<SclTest.ActParams<SclTest.BaseXmlTestCase>['target']>
	sourceXml: string
}) {
	const { project, target, sourceXml } = params
	const sourceQuery = await importSource({ project, xml: sourceXml, fileName: 'P1.icd' })
	const lifecycle = {
		verb: 'ied',
		sourceQuery,
		ref: await onlyIed({ sourceQuery }),
		anchor: await projectRoot(target.query),
		targetInstance: { tagName: 'IED', id: 'bay1-p1' },
	} as const
	const report: DiffReport = await target.query.lifecycle.report(lifecycle).catch(function refused(
		error: unknown,
	): never {
		return expect.fail(`the report was refused: ${String(error)}`)
	})
	return { report, lifecycle }
}
