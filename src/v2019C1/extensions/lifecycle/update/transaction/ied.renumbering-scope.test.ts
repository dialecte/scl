import isdTemplateRevised from '../../integration/ied/fixtures/isd-template-of-a-bay-controller-revised.xml?raw'
import icdVersion2GainingLgos3 from './fixtures/icd-p1-version-2-gaining-lgos-3-carrying-a-uuid.xml?raw'
import projectNorthWithOwnRrec1 from './fixtures/project-north-with-bcu1-holding-its-own-rrec1.xml?raw'
import projectWestLgos2NamingLgos3 from './fixtures/project-west-with-bay1-p1-lgos2-naming-version-2-lgos3.xml?raw'

import { describe, expect } from 'vitest'

import {
	importSource,
	onlyIed,
	projectRoot,
} from '@/v2019C1/extensions/lifecycle/apply/ied-placement-test-steps'
import { runSclTestCases } from '@/v2019C1/test'

import type { SclTest } from '@/v2019C1/test'

// An update that does not start from the IED the consumer names (an ISD template update, found by lineage) renumbers
// nothing: BCU1's own RREC1 is the RREC1 the revision gains, paired by its key as before.
describe('tx.lifecycle.apply - an update not started from the IED, a project logical node holding a key the source adds', () => {
	const testCases: SclTest.TestCases = {
		'BCU1 holding its own RREC1, the revision gaining RREC1, each group at its suggested action → one RREC1, the project s, its inst kept':
			{
				// the revision gains RREC1 in PROT; BCU1's RREC1 there (b0000000-...-0099) carries no templateUuid
				sourceXml: isdTemplateRevised,
				targetXml: projectNorthWithOwnRrec1,
				expectedQueries: [
					'//default:IED[@name="BCU1"]//default:LDevice[@inst="PROT"][count(default:LN[@lnClass="RREC"])=1]/default:LN[@lnClass="RREC"][@inst="1"][@uuid="b0000000-0000-4000-8000-000000000099"]',
				],
			},
	}

	async function act(
		params: SclTest.ActParams<SclTest.BaseXmlTestCase>,
	): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const sourceQuery = await importSource({
			project,
			xml: testCase.sourceXml,
			fileName: 'BCU_Template.isd',
		})
		const lifecycle = {
			verb: 'ied',
			sourceQuery,
			ref: await onlyIed({ sourceQuery }),
			anchor: await projectRoot(target.query),
			targetInstance: { tagName: 'IED', id: 'bcu1' },
		} as const
		const report = await target.query.lifecycle.report(lifecycle)
		await target.transaction(async function applyTheUpdate(tx) {
			// no group named: each at its suggested action
			await tx.lifecycle.apply({ ...lifecycle, report, resolution: { decisions: new Map() } })
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

type ReportCase = SclTest.BaseXmlTestCase & { expected: unknown }

// A logical node whose lineage names an element of the source belongs to that element: it never gives way to another of
// its key, whatever the source adds.
describe('query.lifecycle.report - a project logical node whose lineage another source element claims', () => {
	const testCases: SclTest.TestCases<ReportCase> = {
		'BAY1_P1 s LGOS2 naming version 2 s LGOS3, version 2 gaining LGOS2 → no logical node renumbered':
			{
				// version 2 gains LGOS2 and LGOS3 (a6000000-...-0001); BAY1_P1's LGOS2 carries LGOS3's uuid as its lineage
				sourceXml: icdVersion2GainingLgos3,
				targetXml: projectWestLgos2NamingLgos3,
				expected: [],
			},
	}

	async function act({ project, target, testCase }: SclTest.ActParams<ReportCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const sourceQuery = await importSource({ project, xml: testCase.sourceXml, fileName: 'P1.icd' })
		const ref = await onlyIed({ sourceQuery })
		const anchor = await projectRoot(target.query)
		const report = await target.query.lifecycle
			.report({
				verb: 'ied',
				sourceQuery,
				ref,
				anchor,
				targetInstance: { tagName: 'IED', id: 'bay1-p1' },
			})
			.catch(function refused(error: unknown): never {
				return expect.fail(`the report was refused: ${String(error)}`)
			})
		const renumbered = report.instances
			.flatMap((instance) => instance.groups)
			.flatMap((group) => group.companions)
			.filter((node) => node.givesWayTo !== undefined)
			.map((node) => node.instanceRef?.id)
		expect(renumbered).toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})
