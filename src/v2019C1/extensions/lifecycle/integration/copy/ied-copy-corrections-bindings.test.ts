import { applyCopy, applyCopyFrom } from './copy-helpers'
import targetXml from './fixtures/a-target-holding-the-publisher-p2.scd.xml?raw'
import sourceXml from './fixtures/an-ied-naming-ieds-the-document-lacks.scd.xml?raw'
import { decideFamilies, iedCopyOf, iedNamed } from './ied-copy-helpers'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { SclTest } from '@/v2019C1/test'

// an-ied-naming-ieds-the-document-lacks.scd.xml: P1 has three inputs naming P9 (a block P9 the document lacks: one with an
// internal address, one without) and P2 (held, its block gcb2), an output naming P9, a supervision of gcb9 of P9 (LGOS 1)
// and one of gcb2 of P2 (LGOS 2). The target documents hold P2 (the same uuids), or P2 with the fixed engineering right, or
// neither (another-scd-of-the-project.xml: P9 and P3).

const P1_COPY = iedNamed('P1_1')
const P1_IN_TARGET = iedNamed('P1')
const TARGET_ROOT = { tagName: 'SCL', id: 'target' } as const
const P1_FROM_SOURCE = { ...iedCopyOf('p1'), anchor: TARGET_ROOT }
const LGOS_OF_P9 = '//default:LN[@lnClass="LGOS"][@inst="1"]'
const LGOS_OF_P2 = '//default:LN[@lnClass="LGOS"][@inst="2"]'

// A binding naming an IED the document lacks is reduced in a copy beside the IED, whatever the consumer decides: an input
// to a placeholder keeping its internal address, an output holding nothing but its binding not written.
describe('ied copy corrections - a copy beside the IED, bindings to an IED the document lacks', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		// the input in1... "inG" names P9, which the document lacks
		'P1 beside itself, nothing decided → the input from P9 with an address kept as a placeholder, naming no IED':
			{
				sourceXml,
				expectedQueries: [
					`${P1_COPY}//default:ExtRef[@intAddr="inG"][not(@iedName)][not(@srcCBName)]`,
				],
				unexpectedQueries: [`${P1_COPY}//default:ExtRef[@iedName="P9"]`],
			},
		// the input naming P9 without an internal address
		'P1 beside itself, nothing decided → the input from P9 without an address not written': {
			sourceXml,
			expectedQueries: [`${P1_IN_TARGET}//default:ExtRef[not(@intAddr)][@iedName="P9"]`],
			unexpectedQueries: [`${P1_COPY}//default:ExtRef[not(@intAddr)]`],
		},
		// the output naming P9
		'P1 beside itself, nothing decided → the output naming P9, nothing of its own, not written': {
			sourceXml,
			expectedQueries: [`${P1_IN_TARGET}//default:ExtCtrl[@iedName="P9"]`],
			unexpectedQueries: [`${P1_COPY}//default:ExtCtrl`, `${P1_COPY}//default:Outputs`],
		},
	}

	async function act({
		source,
	}: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<SclTest.ActResult> {
		await expect(applyCopy({ document: source, copy: iedCopyOf('p1') })).resolves.toBe('committed')
		return { assertOn: 'source' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// The supervision of a block the document lacks is cleared in a copy beside the IED, the inputs kept or not; the supervision
// of a block it holds follows the group of inputs.
describe('ied copy corrections - a copy beside the IED, supervisions', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		// inputs kept: gcb9 of P9 is absent, gcb2 of P2 is held
		'P1 beside itself, inputs kept → the supervision of gcb9 (absent) cleared, its logical node stays, the inputs kept decisions apply':
			{
				sourceXml,
				expectedQueries: [
					`${P1_COPY}${LGOS_OF_P9}`,
					`${P1_COPY}//default:ExtRef[@intAddr="in2"][@iedName="P2"][@srcCBName="gcb2"]`,
					`${P1_COPY}//default:Val[.="P2LD0/LLN0.gcb2"]`,
					`${P1_IN_TARGET}//default:Val[.="P9LD0/LLN0.gcb9"]`,
				],
				unexpectedQueries: [`${P1_COPY}//default:Val[.="P9LD0/LLN0.gcb9"]`],
			},
	}

	async function act({
		source,
	}: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<SclTest.ActResult> {
		await expect(
			applyCopy({
				document: source,
				copy: iedCopyOf('p1'),
				decide: decideFamilies({ input: 'accept' }),
			}),
		).resolves.toBe('committed')
		return { assertOn: 'source' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// From another document the supervision follows its publisher: kept with the group of inputs when the target holds it.
describe('ied copy corrections - a copy from another document, supervisions', () => {
	type AnotherCase = SclTest.BaseXmlTestCase & {
		targetXml: string
		families: Readonly<Record<string, 'accept' | 'skip'>>
	}

	const testCases: SclTest.TestCases<AnotherCase> = {
		// the target holds P2 and its gcb2 (the same uuids)
		'P1 into a target holding P2, inputs kept → the supervision of gcb2 kept beside the input': {
			sourceXml,
			targetXml,
			families: { input: 'accept' },
			expectedQueries: [
				`${P1_IN_TARGET}//default:ExtRef[@intAddr="in2"][@iedName="P2"][@srcCBName="gcb2"]`,
				`${P1_IN_TARGET}${LGOS_OF_P2}//default:Val[.="P2LD0/LLN0.gcb2"]`,
			],
			unexpectedQueries: [`${P1_IN_TARGET}//default:Val[.="P9LD0/LLN0.gcb9"]`],
		},
	}

	async function act({
		testCase,
		source,
		target,
	}: SclTest.ActParams<AnotherCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		await expect(
			applyCopyFrom({
				target,
				sourceQuery: source.query,
				copy: P1_FROM_SOURCE,
				decide: decideFamilies(testCase.families),
			}),
		).resolves.toBe('committed')
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})
