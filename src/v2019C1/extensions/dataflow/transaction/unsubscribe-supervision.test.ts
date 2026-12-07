import { runUnsubscribeCases } from './__tests__/unsubscribe-cases'
import stillUsed from './fixtures/unsubscribe/unsubscribe-supervision-still-used.xml?raw'
import supervision from './fixtures/unsubscribe/unsubscribe-supervision.xml?raw'

import { describe } from 'vitest'

import type { UnsubscribeTestCase } from './__tests__/unsubscribe-cases'
import type { SclTest } from '@/v2019C1/test'

const SUBSCRIBER = '//default:IED[@name="S"]'
const REFERENCE = `${SUBSCRIBER}//default:LN[@lnClass="LGOS"]/default:DOI[@name="GoCBRef"]/default:DAI[@name="setSrcRef"]`
function LN0_REVISION(value: string) {
	return `${SUBSCRIBER}//default:LN0/default:DOI[@name="NamPlt"]/default:DAI[@name="paramRev"]/default:Val[.="${value}"]`
}
function LGOS_REVISION(value: string) {
	return `${SUBSCRIBER}//default:LN[@lnClass="LGOS"]/default:DOI[@name="NamPlt"]/default:DAI[@name="paramRev"]/default:Val[.="${value}"]`
}

/** Clearing a `setSrcRef` value changes a parameter: the paramRev of the LN0 of the device and of the LGOS is raised by 10000. */
describe('unsubscribe - the revision of the supervision it clears', () => {
	const testCases: SclTest.TestCases<UnsubscribeTestCase> = {
		'S’s only ExtRef on gcb ended → its LGOS value is cleared, paramRev of the LN0 and of the LGOS raised':
			{
				sourceXml: supervision,
				extRefs: ['ext-s'],
				withCompanions: false,
				result: {
					unbound: ['ext-s'],
					registrations: [{ element: 'iedname-s', effect: 'deleted' }],
					supervisions: ['dai-lgos1'],
					paramRevs: [
						{ val: 'rev-ln0', from: '1', to: '10001' },
						{ val: 'rev-lgos1', from: '1', to: '10001' },
					],
				},
				expectedQueries: [
					`${REFERENCE}[not(default:Val)]`,
					LN0_REVISION('10001'),
					LGOS_REVISION('10001'),
				],
				unexpectedQueries: [LN0_REVISION('1'), LGOS_REVISION('1')],
			},
		'S’s other ExtRef still uses gcb → the LGOS value stays, no revision raised': {
			sourceXml: stillUsed,
			extRefs: ['ext-s1'],
			withCompanions: false,
			result: { unbound: ['ext-s1'] },
			expectedQueries: [
				`${REFERENCE}/default:Val[.="PLD0/LLN0.gcb"]`,
				LN0_REVISION('1'),
				LGOS_REVISION('1'),
			],
		},
	}

	runUnsubscribeCases({ testCases })
})
