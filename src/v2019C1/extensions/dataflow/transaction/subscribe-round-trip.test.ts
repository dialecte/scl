import { GCB, RCB, runRoundTripCases, SMV } from './__tests__/subscribe-cases'
import subscribeGoose from './fixtures/subscribe/subscribe-goose.xml?raw'
import subscribeReport from './fixtures/subscribe/subscribe-report.xml?raw'
import subscribeSv from './fixtures/subscribe/subscribe-sv.xml?raw'

import { describe } from 'vitest'

import type { RoundTripTestCase } from './__tests__/subscribe-cases'
import type { SclTest } from '@/v2019C1/test'

const SUBSCRIBER = '//default:IED[@name="S"]'
const PUBLISHER = '//default:IED[@name="P"]'

/**
 * Subscribing an ExtRef holding an intAddr whose data is in the data set, alone, then unsubscribing it: the registration
 * the subscribe created goes, the control block is as it was, and the ExtRef is unbound with its intAddr (the unsubscribe
 * also clears the data it names).
 */
describe('subscribe - the inverse of unsubscribe', () => {
	const testCases: SclTest.TestCases<RoundTripTestCase> = {
		'GOOSE: ext-general subscribed to gcb then unsubscribed → its IEDName gone, gcb as it was': {
			sourceXml: subscribeGoose,
			extRef: 'ext-general',
			controlBlock: GCB,
			created: 'IEDName',
			expectedQueries: [
				`${SUBSCRIBER}//default:ExtRef[@intAddr="in1"]`,
				`${PUBLISHER}//default:GSEControl[@name="gcb"][@confRev="10000"][@datSet="DS1"]`,
			],
			unexpectedQueries: [
				`${SUBSCRIBER}//default:ExtRef[@intAddr="in1"][@iedName or @srcCBName or @serviceType or @srcCBUuid or @lnUuid]`,
				`${PUBLISHER}//default:GSEControl/default:IEDName`,
			],
		},
		'SV: ext-general subscribed to smv then unsubscribed → its IEDName gone, smv as it was': {
			sourceXml: subscribeSv,
			extRef: 'ext-general',
			controlBlock: SMV,
			created: 'IEDName',
			expectedQueries: [
				`${SUBSCRIBER}//default:ExtRef[@intAddr="in1"]`,
				`${PUBLISHER}//default:SampledValueControl[@name="smv"][@confRev="10000"]`,
			],
			unexpectedQueries: [
				`${SUBSCRIBER}//default:ExtRef[@srcCBName or @serviceType]`,
				`${PUBLISHER}//default:SampledValueControl/default:IEDName`,
			],
		},
		'unbuffered report: ext-report subscribed to rcb then unsubscribed → its ClientLN gone, RptEnabled and rcb as they were':
			{
				sourceXml: subscribeReport,
				extRef: 'ext-report',
				controlBlock: RCB,
				created: 'ClientLN',
				expectedQueries: [
					`${SUBSCRIBER}//default:ExtRef[@intAddr="r1"]`,
					`${PUBLISHER}//default:ReportControl[@name="rcb"][@confRev="10000"]/default:RptEnabled[@max="2"]`,
				],
				unexpectedQueries: [
					`${SUBSCRIBER}//default:ExtRef[@intAddr="r1"][@srcCBName or @serviceType or @iedName]`,
					`${PUBLISHER}//default:ReportControl//default:ClientLN`,
				],
			},
	}

	runRoundTripCases({ testCases })
})
