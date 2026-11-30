import aBayTemplateWhoseCarriedIedSubscribesToAnIedNotCarriedXml from './fixtures/a-bay-template-whose-carried-ied-subscribes-to-an-ied-not-carried.xml?raw'
import twoBayTemplateWhoseSecondIedSubscribesToTheFirstXml from './fixtures/two-bay-template-whose-second-ied-subscribes-to-the-first.xml?raw'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import { ALL_XMLNS_NAMESPACES, CUSTOM_RECORD_ID_ATTRIBUTE, runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { InputProposals } from '@/v2019C1/extensions/lifecycle/contract.types'
import type { InputProposal } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'

const id = CUSTOM_RECORD_ID_ATTRIBUTE
const ns = ALL_XMLNS_NAMESPACES

const scopeRef = { tagName: 'Bay', id: 'source-bay' } as const satisfies Scl.Ref<'Bay'>
const anchor = {
	tagName: 'VoltageLevel',
	id: 'project-voltage-level',
} as const satisfies Scl.Ref<Scl.ElementsOf>

const projectHoldingP2Xml = /* xml */ `
	<SCL ${ns} ${id}="project-root">
		<Substation name="S1" ${id}="project-substation">
			<VoltageLevel name="E1" ${id}="project-voltage-level"/>
		</Substation>
		<IED name="P2" uuid="60000000-0000-4000-8000-000000000001" ${id}="project-p2">
			<AccessPoint name="AP1" ${id}="project-p2-access-point">
				<Server ${id}="project-p2-server">
					<Authentication ${id}="project-p2-authentication"/>
					<LDevice inst="LD1" ${id}="project-p2-device">
						<LN0 lnClass="LLN0" inst="" lnType="LLN0_T" uuid="60000000-0000-4000-8000-000000000002" ${id}="project-p2-lln0"/>
						<LN lnClass="XCBR" inst="1" prefix="" lnType="XCBR_T" uuid="60000000-0000-4000-8000-000000000003" ${id}="project-p2-xcbr"/>
					</LDevice>
				</Server>
			</AccessPoint>
		</IED>
	</SCL>
`

const projectWithoutP2Xml = /* xml */ `
	<SCL ${ns} ${id}="project-root">
		<Substation name="S1" ${id}="project-substation">
			<VoltageLevel name="E1" ${id}="project-voltage-level"/>
		</Substation>
		<!-- no IED P2 -->
	</SCL>
`

const projectHoldingS1Xml = /* xml */ `
	<SCL ${ns} ${id}="project-root">
		<Substation name="S1" ${id}="project-substation">
			<VoltageLevel name="E1" ${id}="project-voltage-level"/>
		</Substation>
		<IED name="S1" uuid="60000000-0000-4000-8000-000000000011" ${id}="project-s1">
			<AccessPoint name="AP1" ${id}="project-s1-access-point">
				<Server ${id}="project-s1-server">
					<Authentication ${id}="project-s1-authentication"/>
					<LDevice inst="LD1" ${id}="project-s1-device">
						<LN0 lnClass="LLN0" inst="" lnType="LLN0_T" uuid="60000000-0000-4000-8000-000000000012" ${id}="project-s1-lln0"/>
						<LN lnClass="XCBR" inst="1" prefix="" lnType="XCBR_T" uuid="60000000-0000-4000-8000-000000000013" ${id}="project-s1-xcbr"/>
					</LDevice>
				</Server>
			</AccessPoint>
		</IED>
	</SCL>
`

type ProposalCase = SclTest.BaseXmlTestCase & {
	expected: { inputProposals: InputProposal[] | undefined }
}

// An input of a carried IED from an IED the template does not hold keeps its names: the report proposes the element of
// the project they name, undecided.
describe('query.lifecycle.report (ssd) - the inputs of a carried IED from an IED not carried', () => {
	const testCases: SclTest.TestCases<ProposalCase> = {
		// S1's input names the XCBR 1 of LD1 of P2; the project holds P2 with that logical node
		'an input from an IED not carried, the project holds what it names → proposed with that element':
			{
				sourceXml: aBayTemplateWhoseCarriedIedSubscribesToAnIedNotCarriedXml,
				targetXml: projectHoldingP2Xml,
				expected: {
					inputProposals: [
						{
							input: { tagName: 'ExtRef', id: 'input-from-p2' },
							candidates: [{ tagName: 'LN', id: 'project-p2-xcbr' }],
						},
					],
				},
			},
		// Q02 placed alone carries S2 only; S2's input names the XCBR 1 of S1, which the file holds for Q01 and the project
		// holds from an earlier placement
		'an input from an IED of the file this placement does not carry, the project holds it → proposed with that element':
			{
				sourceXml: twoBayTemplateWhoseSecondIedSubscribesToTheFirstXml,
				targetXml: projectHoldingS1Xml,
				expected: {
					inputProposals: [
						{
							input: { tagName: 'ExtRef', id: 'input-from-s1' },
							candidates: [{ tagName: 'LN', id: 'project-s1-xcbr' }],
						},
					],
				},
			},
		// S1's input names the XCBR 1 of LD1 of P2; the project holds no P2
		'an input from an IED not carried, the project lacks it → no proposal': {
			sourceXml: aBayTemplateWhoseCarriedIedSubscribesToAnIedNotCarriedXml,
			targetXml: projectWithoutP2Xml,
			expected: { inputProposals: undefined },
		},
	}

	async function act({ source, target, testCase }: SclTest.ActParams<ProposalCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const report = await target.query.lifecycle.report({
			verb: 'ssd',
			sourceQuery: source.query,
			ref: scopeRef,
			anchor,
			scenario: 'instantiate',
		})
		const carried = report.instances.find((instance) =>
			instance.groups.some((group) => group.primary.sourceRef?.id === 'carried-ied'),
		)
		expect({ inputProposals: carried?.inputProposals }).toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

type RefusedCase = SclTest.BaseXmlTestCase & {
	/** The inputs the consumer binds, by the template input's record id, to the element chosen. */
	inputProposals: ReadonlyMap<string, Scl.Ref<Scl.ElementsOf>>
	expected: { key: string; meta: Record<string, unknown> }
}

// A choice of binding is one the report offers: naming an input it does not propose is refused, the project left as it
// was.
describe('query.lifecycle.report (ssd) - a binding chosen for an input not proposed', () => {
	const testCases: SclTest.TestCases<RefusedCase> = {
		// the report proposes S1's input from P2 only; the choice names the IED S1 itself
		'a choice naming an element that is no proposed input → refused, naming it': {
			sourceXml: aBayTemplateWhoseCarriedIedSubscribesToAnIedNotCarriedXml,
			targetXml: projectHoldingP2Xml,
			inputProposals: new Map([['carried-ied', { tagName: 'LN', id: 'project-p2-xcbr' }]]),
			expected: {
				key: 'INPUT_PROPOSAL_NOT_OFFERED',
				meta: { input: { id: 'carried-ied' } },
			},
			expectedQueries: ['//default:IED[@name="P2"]//default:LN[@lnClass="XCBR"][@inst="1"]'],
			unexpectedQueries: ['//default:Bay', '//default:IED[@name="S1"]'],
		},
		// the report proposes S1's input from P2 with the XCBR 1 of P2; the choice names the IED P2 instead
		'a proposed input chosen with an element not offered for it → refused, naming both': {
			sourceXml: aBayTemplateWhoseCarriedIedSubscribesToAnIedNotCarriedXml,
			targetXml: projectHoldingP2Xml,
			inputProposals: new Map([['input-from-p2', { tagName: 'IED', id: 'project-p2' }]]),
			expected: {
				key: 'INPUT_PROPOSAL_NOT_OFFERED',
				meta: {
					input: { id: 'input-from-p2' },
					candidate: { tagName: 'IED', id: 'project-p2' },
				},
			},
			expectedQueries: ['//default:IED[@name="P2"]//default:LN[@lnClass="XCBR"][@inst="1"]'],
			unexpectedQueries: ['//default:Bay', '//default:IED[@name="S1"]'],
		},
	}

	async function act({
		source,
		target,
		testCase,
	}: SclTest.ActParams<RefusedCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		const refusal = await target.query.lifecycle
			.report({
				verb: 'ssd',
				sourceQuery: source.query,
				ref: scopeRef,
				anchor,
				scenario: 'instantiate',
				resolution: { inputProposals: testCase.inputProposals },
			})
			.then(
				() => undefined,
				(error: unknown) => toDialecteError(error),
			)
		expect({ key: refusal?.key, meta: refusal?.meta }).toEqual(testCase.expected)
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

type TrackCase = SclTest.BaseXmlTestCase & {
	expected: { needsDecisions: boolean; proposedInputs: number }
}

// A proposal is offered, never a decision to take: a report holding one and nothing else to decide stays on the fast
// track.
describe('query.lifecycle.report (ssd) - input proposals and the track', () => {
	const testCases: SclTest.TestCases<TrackCase> = {
		// S1's input from P2 is proposed with the XCBR 1 of P2; everything else is added
		'a first placement whose carried IED has a proposed input, nothing else to decide → fast track':
			{
				sourceXml: aBayTemplateWhoseCarriedIedSubscribesToAnIedNotCarriedXml,
				targetXml: projectHoldingP2Xml,
				expected: { needsDecisions: false, proposedInputs: 1 },
			},
	}

	async function act({ source, target, testCase }: SclTest.ActParams<TrackCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const report = await target.query.lifecycle.report({
			verb: 'ssd',
			sourceQuery: source.query,
			ref: scopeRef,
			anchor,
			scenario: 'instantiate',
		})
		const carried = report.instances.find((instance) =>
			instance.groups.some((group) => group.primary.sourceRef?.id === 'carried-ied'),
		)
		expect({
			needsDecisions: report.needsDecisions,
			proposedInputs: carried?.inputProposals?.length ?? 0,
		}).toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

type TakenChoiceCase = SclTest.BaseXmlTestCase & {
	inputProposals: InputProposals
	expected: { refused: string | undefined }
}

// `'none'` and `'all'` name no input: the report takes either, whatever it proposes.
describe('query.lifecycle.report (ssd) - a choice naming no input', () => {
	const testCases: SclTest.TestCases<TakenChoiceCase> = {
		// S1's input from P2 is proposed with the XCBR 1 of P2
		"inputProposals 'all' → reported, not refused": {
			sourceXml: aBayTemplateWhoseCarriedIedSubscribesToAnIedNotCarriedXml,
			targetXml: projectHoldingP2Xml,
			inputProposals: 'all',
			expected: { refused: undefined },
		},
		// S1's input from P2 is proposed with the XCBR 1 of P2
		"inputProposals 'none' → reported, not refused": {
			sourceXml: aBayTemplateWhoseCarriedIedSubscribesToAnIedNotCarriedXml,
			targetXml: projectHoldingP2Xml,
			inputProposals: 'none',
			expected: { refused: undefined },
		},
	}

	async function act({
		source,
		target,
		testCase,
	}: SclTest.ActParams<TakenChoiceCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const refused = await target.query.lifecycle
			.report({
				verb: 'ssd',
				sourceQuery: source.query,
				ref: scopeRef,
				anchor,
				scenario: 'instantiate',
				resolution: { inputProposals: testCase.inputProposals },
			})
			.then(
				() => undefined,
				(error: unknown) => toDialecteError(error)?.key ?? 'unknown',
			)
		expect({ refused }).toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})
