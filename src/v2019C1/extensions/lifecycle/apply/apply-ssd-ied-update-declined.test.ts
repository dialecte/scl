import aBayTemplateWhoseS1GainsPdis1AndSetsADelayXml from '../report/query/fixtures/a-bay-template-whose-s1-gains-pdis-1-and-sets-a-delay.xml?raw'
import aBayTemplateWhoseS1GainsPdis1InADescribedBayXml from '../report/query/fixtures/a-bay-template-whose-s1-gains-pdis-1-in-a-described-bay.xml?raw'
import aBayTemplateWhoseS1GainsPdis1Xml from '../report/query/fixtures/a-bay-template-whose-s1-gains-pdis-1.xml?raw'
import aProjectHoldingTheBayTemplatePlacedOnceAlreadyHoldingPdis1Xml from '../report/query/fixtures/a-project-holding-the-bay-template-placed-once-already-holding-pdis-1.xml?raw'
import aProjectHoldingTheBayTemplatePlacedOnceWithADelayOf100Xml from '../report/query/fixtures/a-project-holding-the-bay-template-placed-once-with-a-delay-of-100.xml?raw'
import aProjectHoldingTheBayTemplatePlacedOnceXml from '../report/query/fixtures/a-project-holding-the-bay-template-placed-once.xml?raw'

import { describe } from 'vitest'

import { allGroups } from '@/v2019C1/extensions/lifecycle/engine/diff'
import { runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

const scopeRef = { tagName: 'Bay', id: 'source-bay' } as const satisfies Scl.Ref<'Bay'>
const anchor = {
	tagName: 'VoltageLevel',
	id: 'project-voltage-level',
} as const satisfies Scl.Ref<Scl.ElementsOf>

function lifecycle(source: SclTest.ActParams<SclTest.BaseXmlTestCase>['source']) {
	return {
		verb: 'ssd',
		sourceQuery: source.query,
		ref: scopeRef,
		anchor,
		scenario: 'template',
	} as const
}

// The consumer accepts what the template brings to the bay and declines what it brings to the IED copy: the copy is left
// exactly as it was, no revision recorded in it.
describe('tx.lifecycle.apply (ssd) - an update whose IED changes are declined leaves the IED copy as it is', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		// the template describes the bay and gives S1 a PDIS 1 no LNode of the bay names: the two decide apart
		'only the bay attribute accepted, the PDIS 1 of S1 declined → the bay is described, S1 unchanged and records no revision':
			{
				sourceXml: aBayTemplateWhoseS1GainsPdis1InADescribedBayXml,
				targetXml: aProjectHoldingTheBayTemplatePlacedOnceXml,
				expectedQueries: ['//default:Bay[@name="Q01"][@desc="Feeder"]'],
				unexpectedQueries: [
					'//default:IED//default:LN[@lnClass="PDIS"]',
					'//default:IED[@name="S1"]//*[contains(local-name(), "SourceFile")]',
				],
			},
	}

	async function act({
		source,
		target,
	}: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		const report = await target.query.lifecycle.report(lifecycle(source))
		// the groups of the topology are accepted, the IED copies' declined
		const decisions = new Map(
			report.instances.flatMap((instance) =>
				instance.groups.map((group) => [
					group.id,
					instance.rootRef?.tagName === 'IED' ? ('skip' as const) : ('accept' as const),
				]),
			),
		)
		await target.transaction(async function applySsd(tx) {
			return tx.lifecycle.apply({ ...lifecycle(source), report, resolution: { decisions } })
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// A template that changes nothing in the instance leaves the IED copy as it is too.
describe('tx.lifecycle.apply (ssd) - an update that changes nothing writes nothing to the IED copy', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		// the project's S1 and bay already hold the PDIS 1 and its LNode, bound to the template's by lineage
		'the instance already holds what the template brings → one PDIS 1 in S1, one in the bay, one IED':
			{
				sourceXml: aBayTemplateWhoseS1GainsPdis1Xml,
				targetXml: aProjectHoldingTheBayTemplatePlacedOnceAlreadyHoldingPdis1Xml,
				expectedQueries: [
					'/default:SCL[count(default:IED)=1]',
					'//default:IED[@name="S1"][count(.//default:LN[@lnClass="PDIS"])=1]',
					'//default:Bay[@name="Q01"][count(default:LNode[@lnClass="PDIS"])=1]',
				],
			},
	}

	async function act({
		source,
		target,
	}: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		const report = await target.query.lifecycle.report(lifecycle(source))
		const decisions = new Map(allGroups(report).map((group) => [group.id, 'accept' as const]))
		await target.transaction(async function applySsd(tx) {
			return tx.lifecycle.apply({ ...lifecycle(source), report, resolution: { decisions } })
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// What the project sets in an IED copy is kept against the template's value, unless the consumer takes the template's over.
describe('tx.lifecycle.apply (ssd) - the values the consumer takes over in an IED copy', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		// the project's S1 sets the operate delay to 100, the template to 150: every value taken over, 150 written to the copy
		'a delay of 100 in S1, the template giving 150, every value taken over → 150 written': {
			sourceXml: aBayTemplateWhoseS1GainsPdis1AndSetsADelayXml,
			targetXml: aProjectHoldingTheBayTemplatePlacedOnceWithADelayOf100Xml,
			expectedQueries: [
				'//default:IED[@name="S1"]//default:LN[@lnClass="PTOC"]/default:DOI[@name="OpDlTmms"]/default:DAI[@name="setVal"]/default:Val[.="150"]',
			],
		},
	}

	async function act({
		source,
		target,
	}: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		const resolution = { takeOver: 'all' } as const
		const report = await target.query.lifecycle.report({ ...lifecycle(source), resolution })
		const decisions = new Map(allGroups(report).map((group) => [group.id, 'accept' as const]))
		await target.transaction(async function applySsd(tx) {
			return tx.lifecycle.apply({
				...lifecycle(source),
				report,
				resolution: { ...resolution, decisions },
			})
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// What is applied is what the report showed: a copy the report left out is not written.
describe('tx.lifecycle.apply (ssd) - a copy the report does not list is not written', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		// the report handed to apply holds the topology's instances only (no group of the bay waits on the IED), every group accepted: S1 gains nothing
		'a report without the IED instance, every group accepted → S1 holds no PDIS 1 and records no revision':
			{
				sourceXml: aBayTemplateWhoseS1GainsPdis1InADescribedBayXml,
				targetXml: aProjectHoldingTheBayTemplatePlacedOnceXml,
				unexpectedQueries: [
					'//default:IED//default:LN[@lnClass="PDIS"]',
					'//default:IED[@name="S1"]//*[contains(local-name(), "SourceFile")]',
				],
				expectedQueries: ['/default:SCL[count(default:IED)=1]'],
			},
	}

	async function act({
		source,
		target,
	}: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		const whole = await target.query.lifecycle.report(lifecycle(source))
		const report = {
			...whole,
			instances: whole.instances.filter((instance) => instance.rootRef?.tagName !== 'IED'),
		}
		const decisions = new Map(allGroups(report).map((group) => [group.id, 'accept' as const]))
		await target.transaction(async function applySsd(tx) {
			return tx.lifecycle.apply({ ...lifecycle(source), report, resolution: { decisions } })
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})
