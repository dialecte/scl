import { RCB, runSubscribeCases } from './__tests__/subscribe-cases'
import subscribeReportFull from './fixtures/subscribe/subscribe-report-full.xml?raw'
import subscribeReportNoRptEnabled from './fixtures/subscribe/subscribe-report-no-rpt-enabled.xml?raw'
import subscribeReportSecondClient from './fixtures/subscribe/subscribe-report-second-client.xml?raw'
import subscribeReport from './fixtures/subscribe/subscribe-report.xml?raw'

import { describe } from 'vitest'

import type { SubscribeTestCase } from './__tests__/subscribe-cases'
import type { SclTest } from '@/v2019C1/test'

const SUBSCRIBER = '//default:IED[@name="S"]'
const REPORT_CONTROL = '//default:IED[@name="P"]//default:ReportControl[@name="rcb"]'

/** One ClientLN per client logical node of a report control block, within the clients its RptEnabled allows. */
describe('subscribe - the ClientLN of the subscriber', () => {
	const testCases: SclTest.TestCases<SubscribeTestCase> = {
		'ext-report of IHMI1 subscribed to the report control block rcb → serviceType Report, a ClientLN naming IHMI1 appended, confRev untouched':
			{
				sourceXml: subscribeReport,
				extRef: 'ext-report',
				controlBlock: RCB,
				result: {
					bound: ['ext-report'],
					registrations: [{ element: 'new ClientLN', effect: 'created' }],
				},
				expectedQueries: [
					`${SUBSCRIBER}//default:ExtRef[@intAddr="r1"][@serviceType="Report"][@srcLDInst="LD0"][@srcLNClass="LLN0"][@srcCBName="rcb"]`,
					`${REPORT_CONTROL}[@confRev="10000"]/default:RptEnabled[@max="2"]/default:ClientLN[@iedName="S"][@apRef="AP1"][@ldInst="LD0"][@lnClass="IHMI"][@lnInst="1"]`,
				],
			},
		'IHMI1 is a client already, ext-report of IHMI2 subscribed (max 2) → a second ClientLN naming IHMI2, with the access point of the first':
			{
				sourceXml: subscribeReportSecondClient,
				extRef: 'ext-report',
				controlBlock: RCB,
				result: {
					bound: ['ext-report'],
					registrations: [{ element: 'new ClientLN', effect: 'created' }],
				},
				expectedQueries: [
					`${REPORT_CONTROL}/default:RptEnabled/default:ClientLN[1][@lnInst="1"]`,
					`${REPORT_CONTROL}/default:RptEnabled/default:ClientLN[2][@iedName="S"][@apRef="AP1"][@lnClass="IHMI"][@lnInst="2"]`,
				],
			},
		'IHMI1 is a client and RptEnabled max is 1, ext-report of IHMI2 subscribed → refused rpt-enabled-full, nothing written':
			{
				sourceXml: subscribeReportFull,
				extRef: 'ext-report',
				controlBlock: RCB,
				refused: 'rpt-enabled-full',
				expectedQueries: [
					`${SUBSCRIBER}//default:ExtRef[@intAddr="r1"][not(@srcCBName or @serviceType)]`,
				],
				unexpectedQueries: [`${REPORT_CONTROL}//default:ClientLN[2]`],
			},
		'rcb has no RptEnabled, ext-report subscribed → RptEnabled created with max 1 and the ClientLN in it':
			{
				sourceXml: subscribeReportNoRptEnabled,
				extRef: 'ext-report',
				controlBlock: RCB,
				result: {
					bound: ['ext-report'],
					registrations: [{ element: 'new ClientLN', effect: 'created' }],
				},
				expectedQueries: [
					`${REPORT_CONTROL}[@confRev="10000"]/default:RptEnabled[@max="1"]/default:ClientLN[@iedName="S"][@apRef="AP1"][@lnClass="IHMI"][@lnInst="1"]`,
				],
			},
	}

	runSubscribeCases({ testCases })
})
