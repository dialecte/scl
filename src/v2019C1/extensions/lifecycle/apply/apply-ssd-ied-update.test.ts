import aBayTemplateWhoseS1GainsPdis1Xml from '../report/query/fixtures/a-bay-template-whose-s1-gains-pdis-1.xml?raw'
import aProjectHoldingTheBayTemplatePlacedOnceWhoseS1HoldsPdis1ButNotTheBayXml from '../report/query/fixtures/a-project-holding-the-bay-template-placed-once-whose-s1-holds-pdis-1-but-not-the-bay.xml?raw'
import aProjectHoldingTheBayTemplatePlacedOnceWhoseS1IsARealIedXml from '../report/query/fixtures/a-project-holding-the-bay-template-placed-once-whose-s1-is-a-real-ied.xml?raw'
import aProjectHoldingTheBayTemplatePlacedOnceWithAFixS1Xml from '../report/query/fixtures/a-project-holding-the-bay-template-placed-once-with-a-fix-s1.xml?raw'
import aProjectHoldingTheBayTemplatePlacedTwiceSharingOneS1Xml from '../report/query/fixtures/a-project-holding-the-bay-template-placed-twice-sharing-one-s1.xml?raw'
import aProjectHoldingTheBayTemplatePlacedTwiceXml from '../report/query/fixtures/a-project-holding-the-bay-template-placed-twice.xml?raw'
import aProjectWhoseQ01LostItsS1ToTheRealP1Xml from '../report/query/fixtures/a-project-whose-q01-lost-its-s1-to-the-real-p1.xml?raw'
import aProjectWhoseQ01S1IsReplacedByTheRealP1Xml from '../report/query/fixtures/a-project-whose-q01-s1-is-replaced-by-the-real-p1.xml?raw'

import { describe } from 'vitest'

import { allGroups } from '@/v2019C1/extensions/lifecycle/engine/diff'
import { runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { LifecycleVerbTarget } from '@/v2019C1/extensions/lifecycle/contract.types'
import type { SclTest } from '@/v2019C1/test'

/** What the `ssd` target takes as `targetInstance`, read from the contract. */
type TargetInstance = NonNullable<Extract<LifecycleVerbTarget, { verb: 'ssd' }>['targetInstance']>

const scopeRef = { tagName: 'Bay', id: 'source-bay' } as const satisfies Scl.Ref<'Bay'>
const anchor = {
	tagName: 'VoltageLevel',
	id: 'project-voltage-level',
} as const satisfies Scl.Ref<Scl.ElementsOf>

type IedUpdateCase = SclTest.BaseXmlTestCase & {
	targetInstance?: TargetInstance
}

// Applying the update of the instances of a substation template reconciles the IED copy of each instance with the
// template's IED, each bay binding what it gains to its own copy; the copies a real IED replaced, the instance lacks or
// the engineering right freezes are not written.
describe('tx.lifecycle.apply (ssd) - an update cascades to the IED copies of each instance', () => {
	const testCases: SclTest.TestCases<IedUpdateCase> = {
		// both copies gain the PDIS 1 the template's S1 gains; each bay's new LNode names its own copy's
		'the template S1 gains PDIS 1, placed twice → each copy gains its PDIS 1, each bay binds it to its own copy':
			{
				sourceXml: aBayTemplateWhoseS1GainsPdis1Xml,
				targetXml: aProjectHoldingTheBayTemplatePlacedTwiceXml,
				expectedQueries: [
					'/default:SCL/default:IED[@name="S1"]//default:LN[@lnClass="PDIS"][@templateUuid="40000000-0000-4000-8000-000000000012"][@uuid][not(@uuid="40000000-0000-4000-8000-000000000012")]',
					'/default:SCL/default:IED[@name="S1_1"]//default:LN[@lnClass="PDIS"][@templateUuid="40000000-0000-4000-8000-000000000012"][@uuid]',
					'//default:Bay[@name="Q01"]/default:LNode[@lnClass="PDIS"][@iedName="S1"][@lnUuid=/default:SCL/default:IED[@name="S1"]//default:LN[@lnClass="PDIS"]/@uuid]',
					'//default:Bay[@name="Q01_1"]/default:LNode[@lnClass="PDIS"][@iedName="S1_1"][@lnUuid=/default:SCL/default:IED[@name="S1_1"]//default:LN[@lnClass="PDIS"]/@uuid]',
					'/default:SCL[count(default:IED)=2]',
				],
			},
		// the update is scoped to the second bay
		'the update scoped to the second bay → the second copy gains its PDIS 1, the first is left as it is':
			{
				sourceXml: aBayTemplateWhoseS1GainsPdis1Xml,
				targetXml: aProjectHoldingTheBayTemplatePlacedTwiceXml,
				targetInstance: { tagName: 'Bay', id: 'second-bay' },
				expectedQueries: ['/default:SCL/default:IED[@name="S1_1"]//default:LN[@lnClass="PDIS"]'],
				unexpectedQueries: ['/default:SCL/default:IED[@name="S1"]//default:LN[@lnClass="PDIS"]'],
			},
		// P1 implements what S1 specifies: S1 and P1 are written no PDIS 1
		'an S1 whose PTOC 1 the real P1 implements → S1 and P1 left as they are': {
			sourceXml: aBayTemplateWhoseS1GainsPdis1Xml,
			targetXml: aProjectWhoseQ01S1IsReplacedByTheRealP1Xml,
			expectedQueries: ['/default:SCL[count(default:IED)=2]'],
			unexpectedQueries: ['//default:IED//default:LN[@lnClass="PDIS"]'],
		},
		// the instance lost its S1: nothing brings it back
		'an instance without its S1 → no IED added, P1 left as it is': {
			sourceXml: aBayTemplateWhoseS1GainsPdis1Xml,
			targetXml: aProjectWhoseQ01LostItsS1ToTheRealP1Xml,
			expectedQueries: ['/default:SCL[count(default:IED)=1]/default:IED[@name="P1"]'],
			unexpectedQueries: [
				'//default:IED[@name="S1"]',
				'//default:IED[@templateUuid="40000000-0000-4000-8000-000000000020"]',
			],
		},
		// the fix right: the data model of S1 is not changed here
		'an S1 holding the fix engineering right → S1 left as it is': {
			sourceXml: aBayTemplateWhoseS1GainsPdis1Xml,
			targetXml: aProjectHoldingTheBayTemplatePlacedOnceWithAFixS1Xml,
			expectedQueries: ['/default:SCL/default:IED[@name="S1"][@engRight="fix"]'],
			unexpectedQueries: ['//default:IED//default:LN[@lnClass="PDIS"]'],
		},
		// the project's S1 carries an ICD source: a real device, never written by the template
		'a copy that is itself a real IED → left as it is, no PDIS 1 written to it': {
			sourceXml: aBayTemplateWhoseS1GainsPdis1Xml,
			targetXml: aProjectHoldingTheBayTemplatePlacedOnceWhoseS1IsARealIedXml,
			expectedQueries: ['/default:SCL/default:IED[@name="S1"]/default:IEDSourceFiles'],
			unexpectedQueries: ['//default:IED//default:LN[@lnClass="PDIS"]'],
		},
		// one S1 serves both bays: it gains its PDIS 1 once, and each bay's new LNode names it
		'both bays tied to one shared S1 → S1 gains one PDIS 1, both bays bind it': {
			sourceXml: aBayTemplateWhoseS1GainsPdis1Xml,
			targetXml: aProjectHoldingTheBayTemplatePlacedTwiceSharingOneS1Xml,
			expectedQueries: [
				'/default:SCL[count(default:IED)=1]/default:IED[@name="S1"][count(.//default:LN[@lnClass="PDIS"])=1]',
				'//default:Bay[@name="Q01"]/default:LNode[@lnClass="PDIS"][@iedName="S1"][@lnUuid=/default:SCL/default:IED[@name="S1"]//default:LN[@lnClass="PDIS"]/@uuid]',
				'//default:Bay[@name="Q01_1"]/default:LNode[@lnClass="PDIS"][@iedName="S1"][@lnUuid=/default:SCL/default:IED[@name="S1"]//default:LN[@lnClass="PDIS"]/@uuid]',
			],
		},
		// S1 holds the PDIS 1 the template gains, the bay lacks its LNode: no copy is written, the new LNode still binds to S1's
		'S1 already holding PDIS 1, the bay lacking its LNode → the bay gains the LNode bound to S1 PDIS 1':
			{
				sourceXml: aBayTemplateWhoseS1GainsPdis1Xml,
				targetXml: aProjectHoldingTheBayTemplatePlacedOnceWhoseS1HoldsPdis1ButNotTheBayXml,
				expectedQueries: [
					'//default:Bay[@name="Q01"]/default:LNode[@lnClass="PDIS"][@iedName="S1"][@lnUuid=/default:SCL/default:IED[@name="S1"]//default:LN[@lnClass="PDIS"]/@uuid]',
				],
				unexpectedQueries: ['//default:LNode[@iedName="None"]'],
			},
	}

	async function act({
		source,
		target,
		testCase,
	}: SclTest.ActParams<IedUpdateCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		const lifecycle = {
			verb: 'ssd',
			sourceQuery: source.query,
			ref: scopeRef,
			anchor,
			scenario: 'template',
			targetInstance: testCase.targetInstance,
		} as const
		const report = await target.query.lifecycle.report(lifecycle)
		// an update waits for the consumer's decisions: every group is accepted
		const decisions = new Map(allGroups(report).map((group) => [group.id, 'accept' as const]))
		await target.transaction(async function applySsd(tx) {
			return tx.lifecycle.apply({ ...lifecycle, report, resolution: { decisions } })
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})
