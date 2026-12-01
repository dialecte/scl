/// <reference types="vite/client" />

import RealIedWithSendersListedXml from './fixtures/cid-real-ied-with-senders-listed.xml?raw'

import { describe, expect } from 'vitest'

import { ALL_XMLNS_NAMESPACES, CUSTOM_RECORD_ID_ATTRIBUTE, runSclTestCases } from '@/v2019C1/test'

import type { CidExtractParams, CidSenderAdded, IidExtractParams } from './ied.types'
import type { SclTest } from '@/v2019C1/test'

type TestCase = SclTest.BaseXmlTestCase & {
	targetXml: string
	params: Omit<CidExtractParams, 'sourceQuery'> | Omit<IidExtractParams, 'sourceQuery'>
	expectedSenders: CidSenderAdded[]
}

const BASE = {
	iedRef: { tagName: 'IED', id: 'selected-ied' },
	tool: 'TEST',
	who: 'test',
} as const

const emptyTarget = /* xml */ `<SCL ${ALL_XMLNS_NAMESPACES} ${CUSTOM_RECORD_ID_ATTRIBUTE}="empty-target"/>`

describe('extract IED - the sending IEDs the file adds, in the result', () => {
	const testCases: SclTest.TestCases<TestCase> = {
		'CID with its senders, GooseA and SvA of PubA, GGIO2 of PubB polled, PubB first in the document -> both listed in document order, each with the control blocks and logical nodes the file holds':
			{
				sourceXml: RealIedWithSendersListedXml,
				targetXml: emptyTarget,
				params: { ...BASE, fileType: 'CID', interactingIeds: 'publishers' },
				expectedQueries: [
					'/default:SCL[count(default:IED)=3]',
					'/default:SCL/default:IED[1][@name="Selected"]',
					'/default:SCL/default:IED[2][@name="PubB"]',
					'/default:SCL/default:IED[3][@name="PubA"]',
					'/default:SCL/default:IED[@name="PubB"]//default:LDevice[@inst="LD1"][count(default:LN0)=1][count(default:LN)=1]/default:LN[@lnClass="GGIO"][@inst="2"]',
					'/default:SCL/default:IED[@name="PubA"]//default:LN0[count(default:GSEControl)=1][count(default:SampledValueControl)=1]',
					'/default:SCL/default:IED[@name="PubA"]//default:LDevice[@inst="LD1"][count(default:LN)=1]/default:LN[@lnClass="GGIO"][@inst="1"]',
				],
				expectedSenders: [
					{
						ied: { tagName: 'IED', id: 'pub-b' },
						name: 'PubB',
						controlBlocks: [],
						logicalNodes: [
							{ tagName: 'LN0', id: 'pub-b-lln0' },
							{ tagName: 'LN', id: 'pub-b-ggio2' },
						],
					},
					{
						ied: { tagName: 'IED', id: 'pub-a' },
						name: 'PubA',
						controlBlocks: [
							{ tagName: 'SampledValueControl', id: 'pub-a-sv-a' },
							{ tagName: 'GSEControl', id: 'pub-a-goose-a' },
						],
						logicalNodes: [
							{ tagName: 'LN0', id: 'pub-a-lln0' },
							{ tagName: 'LN', id: 'pub-a-ggio1' },
						],
					},
				],
			},
		'CID of the IED alone -> no sender listed': {
			sourceXml: RealIedWithSendersListedXml,
			targetXml: emptyTarget,
			params: { ...BASE, fileType: 'CID', interactingIeds: 'none' },
			expectedQueries: ['/default:SCL[count(default:IED)=1]'],
			expectedSenders: [],
		},
		'IID of the IED -> no sender listed': {
			sourceXml: RealIedWithSendersListedXml,
			targetXml: emptyTarget,
			params: { ...BASE, fileType: 'IID' },
			expectedQueries: ['/default:SCL[count(default:IED)=1]'],
			expectedSenders: [],
		},
	}

	runSclTestCases.withExport({ testCases, act })
})

async function act({
	source,
	target,
	testCase,
}: SclTest.ActParams<TestCase>): Promise<SclTest.ActResult> {
	if (!target) throw new Error('target required')
	const { senders } = await target.transaction(async function exportRealIed(tx) {
		return tx.lifecycle.extract.ied({ ...testCase.params, sourceQuery: source.query })
	})
	expect(senders).toEqual(testCase.expectedSenders)
	return { assertOn: 'target' }
}
