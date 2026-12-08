import isdTemplateRevised from '../../integration/ied/fixtures/isd-template-of-a-bay-controller-revised.xml?raw'
import projectTripReportAtBound from '../../report/query/fixtures/project-north-with-bcu1-trip-report-at-the-bound.xml?raw'
import projectTripGooseWithoutConfRev from './fixtures/project-north-with-bcu1-trip-goose-without-conf-rev.xml?raw'
import { updateOfBcu1 } from './ied.deleted-data-conf-rev.test-helpers'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { DeletedDataConfRevCase } from './ied.deleted-data-conf-rev.test-cases.types'
import type { SclTest } from '@/v2019C1/test'

// The update drops PTRC: the entry of the project's data set Trips naming it goes, and the data set with it. The control
// block sending it, TripReport, keeps the confRev 4294967295, the greatest unsigned int: a raise by 10000 would pass
// it, so the apply leaves it as it is. The report says so before anything is decided, with the same decision.
describe('tx.lifecycle.apply - an S-IED update emptying a data set sent by a control block at the bound', () => {
	const testCases: SclTest.TestCases<DeletedDataConfRevCase> = {
		'TripReport at confRev 4294967295, the removal of the entry accepted → the report warns of overflow, the apply leaves the confRev at the bound':
			{
				sourceXml: isdTemplateRevised,
				targetXml: projectTripReportAtBound,
				expectedWarnings: ['conf-rev-not-raised ReportControl 4294967295 overflow'],
				expectedQueries: [
					'//default:ReportControl[@name="TripReport"][not(@datSet)][@confRev="4294967295"]',
				],
				unexpectedQueries: ['//default:DataSet[@name="Trips"]'],
			},
		// `confRev` is optional on a GOOSE control: one stating none has nothing to raise, nothing to warn of
		'TripGoose without a confRev, Trips losing its entry naming PTRC1 → no warning, the apply raises nothing':
			{
				sourceXml: isdTemplateRevised,
				targetXml: projectTripGooseWithoutConfRev,
				expectedWarnings: [],
				expectedQueries: [
					'//default:GSEControl[@name="TripGoose"][@datSet="Trips"][not(@confRev)]',
					'//default:DataSet[@name="Trips"]/default:FCDA[@lnClass="CSWI"]',
				],
				unexpectedQueries: ['//default:DataSet[@name="Trips"]/default:FCDA[@lnClass="PTRC"]'],
			},
	}

	async function act({
		project,
		target,
		testCase,
	}: SclTest.ActParams<DeletedDataConfRevCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		const lifecycle = await updateOfBcu1({ project, target, sourceXml: testCase.sourceXml })
		const report = await target.query.lifecycle.report(lifecycle)
		const warnings = (report.warnings ?? []).flatMap((warning) =>
			warning.code === 'conf-rev-not-raised'
				? [`${warning.code} ${warning.reference.tagName} ${warning.value} ${warning.refusal}`]
				: [],
		)
		expect(warnings).toEqual(testCase.expectedWarnings)
		const groups = report.instances.flatMap((instance) => instance.groups)
		const decisions = new Map(
			groups.map(
				(group) => [group.id, group.requiresDecision ? 'accept' : group.suggestedAction] as const,
			),
		)
		await target.transaction(async function applyUpdate(tx) {
			await tx.lifecycle.apply({ ...lifecycle, report, resolution: { decisions } })
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})
