import aBayTemplateCarryingTheRealP1WhichGainsPdis1Xml from './fixtures/a-bay-template-carrying-the-real-p1-which-gains-pdis-1.xml?raw'
import aBayTemplateWhoseS1GainsPdis1Xml from './fixtures/a-bay-template-whose-s1-gains-pdis-1.xml?raw'
import aBayTemplateWhoseS1SwapsPtoc1ForPdis1Xml from './fixtures/a-bay-template-whose-s1-swaps-ptoc-1-for-pdis-1.xml?raw'
import aProjectHoldingTheBayTemplateCarryingTheRealP1PlacedOnceXml from './fixtures/a-project-holding-the-bay-template-carrying-the-real-p1-placed-once.xml?raw'
import aProjectHoldingTheBayTemplatePlacedOnceAlreadyHoldingPdis1Xml from './fixtures/a-project-holding-the-bay-template-placed-once-already-holding-pdis-1.xml?raw'
import aProjectHoldingTheBayTemplatePlacedOnceWhoseS1IsARealIedXml from './fixtures/a-project-holding-the-bay-template-placed-once-whose-s1-is-a-real-ied.xml?raw'
import aProjectHoldingTheBayTemplatePlacedOnceWithAFixS1Xml from './fixtures/a-project-holding-the-bay-template-placed-once-with-a-fix-s1.xml?raw'
import aProjectHoldingTheBayTemplatePlacedOnceWithAnIedNamingItsS1Xml from './fixtures/a-project-holding-the-bay-template-placed-once-with-an-ied-naming-its-s1.xml?raw'
import aProjectHoldingTheBayTemplatePlacedOnceWithTwoCopiesOfItsS1Xml from './fixtures/a-project-holding-the-bay-template-placed-once-with-two-copies-of-its-s1.xml?raw'
import aProjectHoldingTheBayTemplatePlacedTwiceSharingOneS1Xml from './fixtures/a-project-holding-the-bay-template-placed-twice-sharing-one-s1.xml?raw'
import aProjectHoldingTheBayTemplatePlacedTwiceXml from './fixtures/a-project-holding-the-bay-template-placed-twice.xml?raw'
import aProjectWhoseQ01LostItsS1ToTheRealP1Xml from './fixtures/a-project-whose-q01-lost-its-s1-to-the-real-p1.xml?raw'
import aProjectWhoseQ01S1IsReplacedByTheRealP1Xml from './fixtures/a-project-whose-q01-s1-is-replaced-by-the-real-p1.xml?raw'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { LifecycleVerbTarget } from '@/v2019C1/extensions/lifecycle/contract.types'
import type { ReportWarning } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'

/** What the `ssd` target takes as `targetInstance`, read from the contract. */
type TargetInstance = NonNullable<Extract<LifecycleVerbTarget, { verb: 'ssd' }>['targetInstance']>

const scopeRef = { tagName: 'Bay', id: 'source-bay' } as const satisfies Scl.Ref<'Bay'>
const anchor = {
	tagName: 'VoltageLevel',
	id: 'project-voltage-level',
} as const satisfies Scl.Ref<Scl.ElementsOf>

type CascadeWarning = {
	code: ReportWarning['code']
	reason?: string
	ied?: string
	implementedBy: string[]
	changes?: string[]
}

type IedUpdateCase = SclTest.BaseXmlTestCase & {
	/** The project's bay instance the update is scoped to; every one when absent. */
	targetInstance?: TargetInstance
	expected: {
		/** The IED instances of the report: the copy updated, how it was found, what its groups add. */
		iedInstances: { root: string; correlation: string | undefined; groups: string[] }[]
		warnings: CascadeWarning[]
		/** The other IEDs the update would change, from the report. */
		otherIedImpacts: string[]
		/** Whether a group of the report waits for a decision because it changes another IED. */
		waitsForAnotherIed: boolean
		/** The IED instance each bay's gained LNode group waits on, by the bay it is held in. */
		lnodeWaitsOn: Record<string, string[]>
	}
}

// Updating the instances of a substation template from a newer revision reconciles the IED copy of each instance, as
// the template's IED is updated: one instance per copy, found by lineage. A copy a real IED replaced is left as it is, a
// copy the instance lacks is never added again, a copy frozen by its engineering right is not written; each is told of.
describe('query.lifecycle.report (ssd) - an update cascades to the IED copies of each instance', () => {
	const testCases: SclTest.TestCases<IedUpdateCase> = {
		// Q01 holds S1 and Q01_1 holds S1_1, both placed from the template whose S1 now gains PDIS 1
		'the template S1 gains PDIS 1, placed twice → one IED instance per copy, each found by lineage, each adding its PDIS 1':
			{
				sourceXml: aBayTemplateWhoseS1GainsPdis1Xml,
				targetXml: aProjectHoldingTheBayTemplatePlacedTwiceXml,
				expected: {
					otherIedImpacts: [],
					waitsForAnotherIed: false,
					iedInstances: [
						{ root: 'first-ied', correlation: 'lineage', groups: ['LN:carried-pdis:added'] },
						{ root: 'second-ied', correlation: 'lineage', groups: ['LN:carried-pdis:added'] },
					],
					warnings: [],
					// each bay's PDIS 1 LNode goes with the copy of its own bay, never with the other's
					lnodeWaitsOn: { 'first-bay': ['first-ied'], 'second-bay': ['second-ied'] },
				},
			},
		// the update is scoped to the second bay: the first copy is none of its business
		'the update scoped to the second bay → the second copy only': {
			sourceXml: aBayTemplateWhoseS1GainsPdis1Xml,
			targetXml: aProjectHoldingTheBayTemplatePlacedTwiceXml,
			targetInstance: { tagName: 'Bay', id: 'second-bay' },
			expected: {
				lnodeWaitsOn: { 'second-bay': ['second-ied'] },
				otherIedImpacts: [],
				waitsForAnotherIed: false,
				iedInstances: [
					{ root: 'second-ied', correlation: 'lineage', groups: ['LN:carried-pdis:added'] },
				],
				warnings: [],
			},
		},
		// P1, a real IED (an ICD source), implements the PTOC 1 of Q01 that S1 specifies
		'an S1 whose PTOC 1 the real P1 now implements → no instance for S1, its changes listed as not applied':
			{
				sourceXml: aBayTemplateWhoseS1GainsPdis1Xml,
				targetXml: aProjectWhoseQ01S1IsReplacedByTheRealP1Xml,
				expected: {
					lnodeWaitsOn: { 'first-bay': [] },
					otherIedImpacts: [],
					waitsForAnotherIed: false,
					iedInstances: [],
					warnings: [
						{
							code: 'ied-changes-not-applied',
							reason: 'replaced-by-real-ied',
							ied: 'first-ied',
							implementedBy: ['real-ied'],
							changes: ['LN:carried-pdis'],
						},
					],
				},
			},
		// the S1 of Q01 was deleted, P1 implements its PTOC 1
		'an instance without its S1, the real P1 implementing its PTOC 1 → listed as not in the instance, never added':
			{
				sourceXml: aBayTemplateWhoseS1GainsPdis1Xml,
				targetXml: aProjectWhoseQ01LostItsS1ToTheRealP1Xml,
				expected: {
					lnodeWaitsOn: { 'first-bay': [] },
					otherIedImpacts: [],
					waitsForAnotherIed: false,
					iedInstances: [],
					warnings: [
						{
							code: 'ied-not-in-instance',
							reason: 'absent',
							ied: 'carried-ied',
							implementedBy: ['real-ied'],
						},
					],
				},
			},
		// the template carries P1, a real IED: its update is the ICD's, never the substation template's
		'a real IED the template carries, which gains PDIS 1 → no instance, listed as not applied because it is a real IED':
			{
				sourceXml: aBayTemplateCarryingTheRealP1WhichGainsPdis1Xml,
				targetXml: aProjectHoldingTheBayTemplateCarryingTheRealP1PlacedOnceXml,
				expected: {
					lnodeWaitsOn: { 'first-bay': [] },
					otherIedImpacts: [],
					waitsForAnotherIed: false,
					iedInstances: [],
					warnings: [
						{
							code: 'ied-changes-not-applied',
							reason: 'real-ied',
							ied: 'first-ied',
							implementedBy: [],
							changes: ['LN:carried-pdis'],
						},
					],
				},
			},
		// S1 holds the fix engineering right in the project: only the project with the full right updates it
		'an S1 holding the fix engineering right → no instance, listed as not applied because frozen': {
			sourceXml: aBayTemplateWhoseS1GainsPdis1Xml,
			targetXml: aProjectHoldingTheBayTemplatePlacedOnceWithAFixS1Xml,
			expected: {
				lnodeWaitsOn: { 'first-bay': [] },
				otherIedImpacts: [],
				waitsForAnotherIed: false,
				iedInstances: [],
				warnings: [
					{
						code: 'ied-changes-not-applied',
						reason: 'ied-frozen',
						ied: 'first-ied',
						implementedBy: [],
						changes: ['LN:carried-pdis'],
					},
				],
			},
		},
		// P9, an IED of the project, names the PTOC 1 of S1 the template drops: another IED is changed, so it is offered first
		'the template S1 swaps its PTOC 1 for PDIS 1, P9 naming it → P9 listed as changed, the groups bringing it waiting for a decision':
			{
				sourceXml: aBayTemplateWhoseS1SwapsPtoc1ForPdis1Xml,
				targetXml: aProjectHoldingTheBayTemplatePlacedOnceWithAnIedNamingItsS1Xml,
				expected: {
					iedInstances: [
						{
							root: 'first-ied',
							correlation: 'lineage',
							groups: ['LN:carried-pdis:added', 'LN:undefined:removed', 'ExtRef:undefined:removed'],
						},
					],
					warnings: [],
					lnodeWaitsOn: { 'first-bay': ['first-ied'] },
					otherIedImpacts: ['P9:deleted'],
					waitsForAnotherIed: true,
				},
			},
		// the project's S1 already holds PDIS 1: the update brings it nothing, so nothing is listed for it
		'the template S1 gains PDIS 1, the instance already holding it → no group in the IED copy, nothing warned':
			{
				sourceXml: aBayTemplateWhoseS1GainsPdis1Xml,
				targetXml: aProjectHoldingTheBayTemplatePlacedOnceAlreadyHoldingPdis1Xml,
				expected: {
					iedInstances: [{ root: 'first-ied', correlation: 'lineage', groups: [] }],
					warnings: [],
					lnodeWaitsOn: {},
					otherIedImpacts: [],
					waitsForAnotherIed: false,
				},
			},
		// the project's S1 carries the template's lineage and an ICD source: a real device, never written by the template
		'a copy that is itself a real IED (an ICD source) → no instance, listed as not applied because it is a real IED':
			{
				sourceXml: aBayTemplateWhoseS1GainsPdis1Xml,
				targetXml: aProjectHoldingTheBayTemplatePlacedOnceWhoseS1IsARealIedXml,
				expected: {
					iedInstances: [],
					warnings: [
						{
							code: 'ied-changes-not-applied',
							reason: 'real-ied',
							ied: 'first-ied',
							implementedBy: [],
							changes: ['LN:carried-pdis'],
						},
					],
					lnodeWaitsOn: { 'first-bay': [] },
					otherIedImpacts: [],
					waitsForAnotherIed: false,
				},
			},
		// the bay is tied to two copies of the template's S1 (S1 for the PTOC 1, S1_2 for the PDIS 1): none is chosen
		'a bay tied to two copies of the template S1 → no instance, listed as not in the instance because ambiguous':
			{
				sourceXml: aBayTemplateWhoseS1GainsPdis1Xml,
				targetXml: aProjectHoldingTheBayTemplatePlacedOnceWithTwoCopiesOfItsS1Xml,
				expected: {
					iedInstances: [],
					warnings: [
						{
							code: 'ied-not-in-instance',
							reason: 'ambiguous',
							ied: 'carried-ied',
							implementedBy: [],
						},
					],
					lnodeWaitsOn: {},
					otherIedImpacts: [],
					waitsForAnotherIed: false,
				},
			},
		// one S1 serves both bays: it is updated once and each bay's gained LNode waits on that one copy
		'both bays tied to one shared S1 → one instance for S1, each bay LNode waiting on it': {
			sourceXml: aBayTemplateWhoseS1GainsPdis1Xml,
			targetXml: aProjectHoldingTheBayTemplatePlacedTwiceSharingOneS1Xml,
			expected: {
				iedInstances: [
					{ root: 'first-ied', correlation: 'lineage', groups: ['LN:carried-pdis:added'] },
				],
				warnings: [],
				lnodeWaitsOn: { 'first-bay': ['first-ied'], 'second-bay': ['first-ied'] },
				otherIedImpacts: [],
				waitsForAnotherIed: false,
			},
		},
	}

	async function act({
		source,
		target,
		testCase,
	}: SclTest.ActParams<IedUpdateCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const report = await target.query.lifecycle.report({
			verb: 'ssd',
			sourceQuery: source.query,
			ref: scopeRef,
			anchor,
			scenario: 'template',
			targetInstance: testCase.targetInstance,
		})
		const iedInstances = report.instances.filter((instance) => instance.rootRef?.tagName === 'IED')
		const cascade = (report.warnings ?? []).flatMap((warning): CascadeWarning[] => {
			if (warning.code === 'ied-changes-not-applied') {
				return [
					{
						code: warning.code,
						reason: warning.reason,
						ied: warning.ied.id,
						implementedBy: warning.implementedBy.map((ref) => ref.id ?? ''),
						changes: warning.changes.map((change) => `${change.tagName}:${change.id}`),
					},
				]
			}
			if (warning.code === 'ied-not-in-instance') {
				return [
					{
						code: warning.code,
						reason: warning.reason,
						ied: warning.source.id,
						implementedBy: warning.implementedBy.map((ref) => ref.id ?? ''),
					},
				]
			}
			return []
		})
		const iedRootOfGroup = new Map(
			iedInstances.flatMap((instance) =>
				instance.groups.map((group) => [group.id, instance.rootRef?.id ?? ''] as const),
			),
		)
		const lnodeWaitsOn: Record<string, string[]> = {}
		for (const instance of report.instances) {
			for (const group of instance.groups) {
				if (group.primary.tagName !== 'LNode' || group.primary.change !== 'added') continue
				lnodeWaitsOn[instance.rootRef?.id ?? ''] = group.dependsOn.flatMap(
					(id) => iedRootOfGroup.get(id) ?? [],
				)
			}
		}
		expect({
			iedInstances: iedInstances.map((instance) => ({
				root: instance.rootRef?.id ?? '',
				correlation: instance.correlation,
				groups: instance.groups.map(
					(group) =>
						`${group.primary.tagName}:${group.primary.sourceRef?.id}:${group.primary.change}`,
				),
			})),
			warnings: cascade,
			lnodeWaitsOn,
			otherIedImpacts: [
				...new Set((report.otherIedImpacts ?? []).map(({ ied, effect }) => `${ied}:${effect}`)),
			],
			waitsForAnotherIed: report.instances
				.flatMap((instance) => instance.groups)
				.some((group) => group.requiresDecision === 'changes-another-ied'),
		}).toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})
