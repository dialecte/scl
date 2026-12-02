import { assertParity } from './__tests__/assert-parity'
import {
	assertDataflow,
	buildScd,
	EXT_REF_BY_CONTROL_BLOCK_UUID,
	EXT_REF_BY_REPORT,
	gooseControlBlock,
	iedNameB1ByAccessPoint,
	REFS,
	reportControlBlockWith,
	SECOND_ACCESS_POINT_OF_B1,
	sourceRef,
	xcbrWithExtRef,
} from './__tests__/dataflow-fixture'
import { ofSourceRef } from './of-source-ref'

import { describe } from 'vitest'

import { CUSTOM_RECORD_ID_ATTRIBUTE, runSclTestCases } from '@/v2019C1/test'

import type { ExpectedDataflow } from './__tests__/dataflow-fixture.types'
import type { SclTest } from '@/v2019C1/test'

type TestCase = SclTest.BaseXmlTestCase & ExpectedDataflow

async function act({ source }: SclTest.ActParams<TestCase>): Promise<void> {
	const dataflow = await ofSourceRef(source.query, { ref: REFS.sourceRef })
	assertDataflow({ dataflow, expected: arguments[0].testCase })
	await assertParity({ query: source.query, signal: REFS.sourceRef })
}

describe('ofSourceRef — the apRef of the registration', () => {
	const testCases: SclTest.TestCases<TestCase> = {
		'IEDName naming the subscriber access point by its uuid, its apRef naming no access point of that IED → registration by access point, the apRef dangling':
			{
				allowIncoherentReferences: 'the apRef names no access point of the subscriber',
				sourceXml: buildScd({
					signals: sourceRef('extRefUuid="uuid-ext-ref"'),
					receiverLogicalNodes: xcbrWithExtRef(EXT_REF_BY_CONTROL_BLOCK_UUID),
					controlBlocks: gooseControlBlock(
						iedNameB1ByAccessPoint({ apRef: 'APX', apUuid: 'uuid-ap1-b1' }),
					),
				}),
				expectedImplementation: {
					registration: { element: REFS.iedNameB1, names: 'ap' },
					dangling: [{ element: REFS.iedNameB1, attribute: 'apRef', value: 'APX' }],
				},
			},
		'IEDName naming the second access point of the subscriber by its apRef → nothing dangling': {
			sourceXml: buildScd({
				signals: sourceRef('extRefUuid="uuid-ext-ref"'),
				receiverLogicalNodes: xcbrWithExtRef(EXT_REF_BY_CONTROL_BLOCK_UUID),
				receiverAccessPoints: SECOND_ACCESS_POINT_OF_B1,
				controlBlocks: gooseControlBlock(
					iedNameB1ByAccessPoint({ apRef: 'AP2', apUuid: 'uuid-ap2-b1' }),
				),
			}),
			expectedImplementation: {
				registration: { element: REFS.iedNameB1, names: 'ap' },
				dangling: [],
			},
		},
		'IEDName naming an IED the document does not hold, its apRef naming no access point → no registration, nothing dangling':
			{
				sourceXml: buildScd({
					signals: sourceRef('extRefUuid="uuid-ext-ref"'),
					receiverLogicalNodes: xcbrWithExtRef(EXT_REF_BY_CONTROL_BLOCK_UUID),
					controlBlocks: gooseControlBlock(
						/* xml */ `<IEDName apRef="APX" ${CUSTOM_RECORD_ID_ATTRIBUTE}="iedname-unknown">NOIED</IEDName>`,
					),
				}),
				expectedImplementation: { dangling: [] },
			},
		'ClientLN naming the subscriber logical node by its uuid, its apRef naming no access point of that IED → registration by logical node, the apRef dangling':
			{
				allowIncoherentReferences: 'the apRef names no access point of the subscriber',
				sourceXml: buildScd({
					signals: sourceRef('extRefUuid="uuid-ext-ref"'),
					receiverLogicalNodes: xcbrWithExtRef(EXT_REF_BY_REPORT),
					controlBlocks: reportControlBlockWith(
						/* xml */ `<ClientLN iedName="B1" ldInst="LD0" lnClass="XCBR" lnInst="1" apRef="APX" lnUuid="uuid-xcbr" ${CUSTOM_RECORD_ID_ATTRIBUTE}="client-ln-b1"/>`,
					),
				}),
				expectedImplementation: {
					registration: { element: REFS.clientLnB1, names: 'ln' },
					dangling: [{ element: REFS.clientLnB1, attribute: 'apRef', value: 'APX' }],
				},
			},
	}

	runSclTestCases.withoutExport<TestCase>({ testCases, act, hooks: {} })
})
