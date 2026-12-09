import { applyCopy, reportCopy } from './copy-helpers'
import iedsXml from './fixtures/ieds-to-copy.scd.xml?raw'
import { iedCopyOf, iedNamed, reportNodes } from './ied-copy-helpers'
import { readsOfCopyApply, readsOfCopyReport, tagReads } from './ied-copy-reads'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { SclTest } from '@/v2019C1/test'

// ieds-to-copy.scd.xml: P2 holds two GSEControls (gcb1 with the appID P2LD0/LLN0.gcb1, naming P2 as an object reference),
// two SV blocks (smvID P2SV1, P2SV2) and two LDevices with an ldName (AuxLD, named by a Val of its logical node; AuxLD2);
// P6 and P9 hold appIDs of their own.

const P2_COPY = iedNamed('P2_1')
const RENEWED_ATTRIBUTES = ['appID', 'smvID', 'ldName']
const RENEWED_TAGS = ['GSEControl', 'SampledValueControl', 'LDevice']

// An appID, an smvID and a set ldName are unique in the whole project: the copy follows the rename of its IED where the
// value names the IED as an object reference, numbers any other value, and numbers further a value that is taken.
describe('ied copy - identifiers made unique', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		// P2 beside itself
		'P2 beside itself → the copy’s appID follows the new name, the original’s unchanged': {
			sourceXml: iedsXml,
			expectedQueries: [
				`${P2_COPY}//default:GSEControl[@name="gcb1"][@appID="P2_1LD0/LLN0.gcb1"]`,
				`${iedNamed('P2')}//default:GSEControl[@name="gcb1"][@appID="P2LD0/LLN0.gcb1"]`,
			],
		},
		// P2 beside itself
		'P2 beside itself → the copy’s second appID, smvID and ldName follow the same rules': {
			sourceXml: iedsXml,
			expectedQueries: [
				`${P2_COPY}//default:GSEControl[@name="gcb2"][@appID="P2_1LD0/LLN0.gcb2"]`,
				`${P2_COPY}//default:SampledValueControl[@name="smv2"][@smvID="P2SV2_1"]`,
				`${P2_COPY}//default:LDevice[@inst="LD2"][@ldName="AuxLD2_1"]`,
			],
		},
		// P2’s second sampled value block carries an smvID naming no IED
		'P2 beside itself → the copy’s smvID not naming an IED is numbered, the original’s unchanged': {
			sourceXml: iedsXml,
			expectedQueries: [
				`${P2_COPY}//default:SampledValueControl[@smvID="P2SV1_1"]`,
				`${iedNamed('P2')}//default:SampledValueControl[@smvID="P2SV1"]`,
			],
		},
		// P2 beside itself
		'P2 beside itself → the copy’s set ldName is numbered and the Val naming it inside the copy follows':
			{
				sourceXml: iedsXml,
				expectedQueries: [
					`${P2_COPY}//default:LDevice[@inst="LD1"][@ldName="AuxLD_1"]`,
					`${P2_COPY}//default:Val[.="AuxLD_1/GGIO3.Ind"]`,
					`${iedNamed('P2')}//default:LDevice[@inst="LD1"][@ldName="AuxLD"]`,
					`${iedNamed('P2')}//default:Val[.="AuxLD/GGIO3.Ind"]`,
				],
				unexpectedQueries: [`${P2_COPY}//default:Val[.="AuxLD/GGIO3.Ind"]`],
			},
	}

	async function act({
		source,
	}: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<SclTest.ActResult> {
		await expect(applyCopy({ document: source, copy: iedCopyOf('p2') })).resolves.toBe('committed')
		return { assertOn: 'source' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// The report lists the values it renews on the copy's nodes, as the apply writes them.
describe('ied copy - the renewed identifiers, reported', () => {
	type RenewedCase = SclTest.BaseXmlTestCase & { expected: string[] }

	const testCases: SclTest.TestCases<RenewedCase> = {
		// P2 holds two appIDs, two smvIDs and two set ldNames
		'P2 beside itself → each appID, smvID and ldName listed as a change of the copy’s node': {
			sourceXml: iedsXml,
			expected: [
				'GSEControl appID P2LD0/LLN0.gcb1 → P2_1LD0/LLN0.gcb1',
				'GSEControl appID P2LD0/LLN0.gcb2 → P2_1LD0/LLN0.gcb2',
				'LDevice ldName AuxLD → AuxLD_1',
				'LDevice ldName AuxLD2 → AuxLD2_1',
				'SampledValueControl smvID P2SV1 → P2SV1_1',
				'SampledValueControl smvID P2SV2 → P2SV2_1',
			],
		},
	}

	async function act({ testCase, source }: SclTest.ActParams<RenewedCase>): Promise<void> {
		const renewed = reportCopy({ document: source, copy: iedCopyOf('p2') }).then(
			function listRenewed(report) {
				return reportNodes(report)
					.flatMap((node) =>
						(node.attributeChanges ?? [])
							.filter((change) => RENEWED_ATTRIBUTES.includes(change.name))
							.map((change) => `${node.tagName} ${change.name} ${change.before} → ${change.after}`),
					)
					.sort()
			},
		)
		await expect(renewed).resolves.toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// The values to renew are read once per attribute for the whole project, never once per value: P2 holds two values of
// each renewed tag, and the report and the apply read each tag once.
describe('ied copy - the reads of the renewal, reported', () => {
	type ReadsCase = SclTest.BaseXmlTestCase & { expected: string[] }

	const testCases: SclTest.TestCases<ReadsCase> = {
		// P2 holds two GSEControls, two SampledValueControls and two LDevices with an ldName
		'P2 beside itself → each renewed tag read once for the project by the report': {
			sourceXml: iedsXml,
			expected: ['GSEControl 1', 'SampledValueControl 1', 'LDevice 1'],
		},
	}

	async function act({ testCase, source }: SclTest.ActParams<ReadsCase>): Promise<void> {
		const counted = readsOfCopyReport({ source, copy: iedCopyOf('p2') }).then((calls) =>
			tagReads({ calls, tags: RENEWED_TAGS }),
		)
		await expect(counted).resolves.toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

describe('ied copy - the reads of the renewal, applied', () => {
	type ReadsCase = SclTest.BaseXmlTestCase & { expected: string[] }

	const testCases: SclTest.TestCases<ReadsCase> = {
		// P2 holds two GSEControls, two SampledValueControls and two LDevices with an ldName
		'P2 beside itself → each renewed tag read once for the project by the apply': {
			sourceXml: iedsXml,
			expected: ['GSEControl 1', 'SampledValueControl 1', 'LDevice 1'],
		},
	}

	async function act({ testCase, source }: SclTest.ActParams<ReadsCase>): Promise<void> {
		const counted = readsOfCopyApply({ source, copy: iedCopyOf('p2') }).then((calls) =>
			tagReads({ calls, tags: RENEWED_TAGS }),
		)
		await expect(counted).resolves.toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})
