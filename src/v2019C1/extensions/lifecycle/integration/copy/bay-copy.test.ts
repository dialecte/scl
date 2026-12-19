import { B1_COPY, B1_IN_VL1 } from './bay-copy-helpers.constants'
import { applyCopy } from './copy-helpers'
import bayXml from './fixtures/a-bay-to-copy.xml?raw'
import lineageXml from './fixtures/a-bay-with-lineage.xml?raw'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { CopyCase } from './copy-helpers.types'
import type { SclTest } from '@/v2019C1/test'

// a-bay-to-copy.xml: S1/VL1/B1 holds the nodes L1 (n1) and L2 (n2), the breaker QA1 whose terminals t1 and t2 name them and
// the function F1 (f1). B2 holds nothing. S1/VL2 holds nothing.

// A Bay is copied with everything it holds: the copy is a clone with its own uuids, its nodes' paths and the terminals
// naming them rebuilt from where it lands, the original untouched, no file recorded as the copy's source.
describe('bay copy - the copy written beside the original', () => {
	type CopiedCase = SclTest.BaseXmlTestCase & { copy: CopyCase }

	const testCases: SclTest.TestCases<CopiedCase> = {
		// B1 under its own VoltageLevel: its name is taken
		'B1 beside itself in VL1 → B1_1 holding QA1, L1, L2 and F1, the nodes and the function with a new uuid':
			{
				sourceXml: bayXml,
				copy: B1_IN_VL1,
				expectedQueries: [
					`${B1_COPY}/default:ConductingEquipment[@name="QA1"]`,
					`${B1_COPY}/default:ConnectivityNode[@name="L1"][not(@uuid="n1")][@uuid]`,
					`${B1_COPY}/default:ConnectivityNode[@name="L2"][not(@uuid="n2")][@uuid]`,
					`${B1_COPY}/default:Function[@name="F1"][not(@uuid="f1")][@uuid]`,
				],
				unexpectedQueries: [
					'//default:Bay[@name="B1_2"]',
					'//default:VoltageLevel[@name="VL1"]/default:Bay[@name="B1"][2]',
				],
			},
		// L1 and L2 are the nodes of the copy: their path names the copy
		'B1 beside itself in VL1 → the nodes of B1_1 are pathed under B1_1': {
			sourceXml: bayXml,
			copy: B1_IN_VL1,
			expectedQueries: [
				`${B1_COPY}/default:ConnectivityNode[@name="L1"][@pathName="S1/VL1/B1_1/L1"]`,
				`${B1_COPY}/default:ConnectivityNode[@name="L2"][@pathName="S1/VL1/B1_1/L2"]`,
			],
		},
		// QA1's terminals name L1 and L2 of B1: the copy's name the copy's nodes, every derived attribute included
		'B1 beside itself in VL1 → the terminals of B1_1 name the nodes of B1_1, by path, by names and by uuid':
			{
				sourceXml: bayXml,
				copy: B1_IN_VL1,
				expectedQueries: [
					`${B1_COPY}//default:Terminal[@name="T1"][@connectivityNode="S1/VL1/B1_1/L1"][@bayName="B1_1"][@voltageLevelName="VL1"][@substationName="S1"][@cNodeName="L1"][@cNodeUuid = ${B1_COPY}/default:ConnectivityNode[@name="L1"]/@uuid]`,
					`${B1_COPY}//default:Terminal[@name="T2"][@connectivityNode="S1/VL1/B1_1/L2"][@bayName="B1_1"][@cNodeName="L2"][@cNodeUuid = ${B1_COPY}/default:ConnectivityNode[@name="L2"]/@uuid]`,
				],
			},
		// the original is the project's, not the copy's
		'B1 beside itself in VL1 → B1 untouched: its uuids, its paths and the names its terminals hold':
			{
				sourceXml: bayXml,
				copy: B1_IN_VL1,
				expectedQueries: [
					// the copy is written, so an original left alone is the pass's doing
					B1_COPY,
					'//default:Bay[@name="B1"]/default:ConnectivityNode[@name="L1"][@uuid="n1"][@pathName="S1/VL1/B1/L1"]',
					'//default:Bay[@name="B1"]//default:Terminal[@name="T1"][@connectivityNode="S1/VL1/B1/L1"][@cNodeUuid="n1"][@bayName="B1"]',
					'//default:Bay[@name="B1"]/default:Function[@uuid="f1"]',
				],
			},
		// the source carries its own lineage: a copy conserves it; the instantiate lineage, the uuid of the
		// source element written as templateUuid, is what the row above refuses
		'B1 with its own lineage beside itself in VL1 → B1_1 and its node keep their templateUuid': {
			sourceXml: lineageXml,
			copy: B1_IN_VL1,
			expectedQueries: [
				`${B1_COPY}[@templateUuid="tb1"]`,
				`${B1_COPY}/default:ConnectivityNode[@name="L1"][@templateUuid="tl1"][not(@uuid="n1")]`,
			],
			unexpectedQueries: [`${B1_COPY}//*[@templateUuid="b1"]`, `${B1_COPY}//*[@templateUuid="n1"]`],
		},
		// a copy names no file it is placed from: nothing the copy holds says one
		'B1 beside itself in VL1 → no file recorded as the source of the copy': {
			sourceXml: bayXml,
			copy: B1_IN_VL1,
			expectedQueries: [B1_COPY],
			// the placement of a template writes its provenance at the document and a lineage on what it places; a copy neither
			unexpectedQueries: ['//default:SclFileReference', `${B1_COPY}//*[@templateUuid]`],
		},
	}

	async function act({
		testCase,
		source,
	}: SclTest.ActParams<CopiedCase>): Promise<SclTest.ActResult> {
		await expect(applyCopy({ document: source, copy: testCase.copy })).resolves.toBe('committed')
		return { assertOn: 'source' }
	}

	runSclTestCases.withExport({ testCases, act })
})
