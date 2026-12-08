import isdTemplateRevised from '../../integration/ied/fixtures/isd-template-of-a-bay-controller-revised.xml?raw'
import projectTripReportAtBoundWithSecondEntry from './fixtures/project-north-with-bcu1-trip-report-at-the-bound-and-a-second-entry.xml?raw'
import projectTripReportAtBound from './fixtures/project-north-with-bcu1-trip-report-at-the-bound.xml?raw'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { Config, Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'
import type * as Core from '@dialecte/core'

type ReportCase = SclTest.BaseXmlTestCase & {
	/** What the update's removals do to TripReport, sorted. */
	expectedEffects: string[]
}

// TripReport sends the data set Trips and states confRev 4294967295, the greatest unsigned int. The removal of Trips
// clears its `datSet`; the confRev cannot be raised by 10000: it is left, and the removal's side effects say so.
describe('report: what the removal of a data set does to a control block at the bound of its confRev', () => {
	const testCases: SclTest.TestCases<ReportCase> = {
		'the update dropping the entry of Trips, TripReport at 4294967295 → TripReport listed cleared and conf-rev-not-raised':
			{
				sourceXml: isdTemplateRevised,
				targetXml: projectTripReportAtBound,
				expectedEffects: ['cleared', 'conf-rev-not-raised'],
			},
		// Trips keeps its entry naming CSWI1: the data set stays, TripReport is not cleared, its confRev would be raised
		'the update dropping the entry of PTRC, Trips keeps another, TripReport at 4294967295 → TripReport listed conf-rev-not-raised only':
			{
				sourceXml: isdTemplateRevised,
				targetXml: projectTripReportAtBoundWithSecondEntry,
				expectedEffects: ['conf-rev-not-raised'],
			},
	}

	async function act({ project, target, testCase }: SclTest.ActParams<ReportCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const imported = await project.importFile(
			new File([testCase.sourceXml], 'BCU_Template.isd', { type: 'text/xml' }),
		)
		const sourceQuery = project.openDocument(imported.documentId).query
		const root = await target.query.getRoot()
		const specification = await iedNamed(sourceQuery, 'SPECIFICATION')
		const bcu1 = await iedNamed(target.query, 'BCU1')
		const report = await target.query.lifecycle.report({
			verb: 'ied',
			sourceQuery,
			ref: specification,
			anchor: { tagName: 'SCL', id: root.id },
			scenario: 'template',
			targetInstance: bcu1,
		})
		const [tripReport] = await target.query.findByAttributes({
			tagName: 'ReportControl',
			attributes: { name: 'TripReport' },
		})
		// the group removing the entry naming PTRC1 lists what its removal does to the control block
		const effects = report.instances
			.flatMap((instance) => instance.groups)
			.filter((group) => group.primary.tagName === 'FCDA')
			.flatMap((group) => group.sideEffects ?? [])
			.filter((entry) => entry.element.id === tripReport?.id)
			.map((entry) => entry.effect)
		expect([...new Set(effects)].sort()).toEqual(testCase.expectedEffects)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// The same control block, its data set deleted outright: the commit writes the delete and leaves the confRev.
describe('tx.delete - a data set sent by a control block at the bound of its confRev', () => {
	const testCases: SclTest.TestCases = {
		'Trips deleted, TripReport at 4294967295 → committed, TripReport without a data set, its confRev left at the bound':
			{
				sourceXml: isdTemplateRevised,
				targetXml: projectTripReportAtBound,
				expectedQueries: [
					'//default:ReportControl[@name="TripReport"][not(@datSet)][@confRev="4294967295"]',
				],
				unexpectedQueries: ['//default:DataSet[@name="Trips"]'],
			},
	}

	async function act({
		target,
	}: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		const [trips] = await target.query.findByAttributes({
			tagName: 'DataSet',
			attributes: { name: 'Trips' },
		})
		if (!trips) throw new Error('no data set Trips')
		await target.transaction(async function deleteTrips(tx) {
			await tx.delete({ tagName: 'DataSet', id: trips.id })
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

async function iedNamed(query: Core.Query<Config>, name: string): Promise<Scl.Ref<'IED'>> {
	const [ied] = await query.findByAttributes({ tagName: 'IED', attributes: { name } })
	if (!ied) throw new Error(`no IED ${name}`)
	return { tagName: 'IED', id: ied.id }
}

// The data set stays and loses one entry: the commit raises TripReport's confRev by one step, which it cannot at the
// bound: the control block is left as it is, and the commit goes on.
describe('tx.delete - an entry of a data set that stays, sent by a control block at the bound of its confRev', () => {
	const testCases: SclTest.TestCases = {
		'the entry naming PTRC1 deleted, TripReport at 4294967295 → committed, Trips keeps its other entry, the confRev left at the bound':
			{
				sourceXml: isdTemplateRevised,
				targetXml: projectTripReportAtBoundWithSecondEntry,
				expectedQueries: [
					'//default:ReportControl[@name="TripReport"][@datSet="Trips"][@confRev="4294967295"]',
					'//default:DataSet[@name="Trips"]/default:FCDA[@lnClass="CSWI"]',
				],
				unexpectedQueries: ['//default:DataSet[@name="Trips"]/default:FCDA[@lnClass="PTRC"]'],
			},
	}

	async function act({
		target,
	}: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		const [entry] = await target.query.findByAttributes({
			tagName: 'FCDA',
			attributes: { lnClass: 'PTRC' },
		})
		if (!entry) throw new Error('no entry naming PTRC')
		await target.transaction(async function deleteEntry(tx) {
			await tx.delete({ tagName: 'FCDA', id: entry.id })
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})
