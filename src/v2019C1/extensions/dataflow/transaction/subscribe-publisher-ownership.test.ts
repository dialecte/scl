import { GCB, RCB, RCB_NONE, runSubscribeCases } from './__tests__/subscribe-cases'
import subscribePublisherFixImporterReport from './fixtures/subscribe/subscribe-publisher-fix-importer-report.xml?raw'
import subscribePublisherFixOwnerReport from './fixtures/subscribe/subscribe-publisher-fix-owner-report.xml?raw'
import subscribePublisherFixWiden from './fixtures/subscribe/subscribe-publisher-fix-widen.xml?raw'

import { describe } from 'vitest'

import type { SubscribeTestCase } from './__tests__/subscribe-cases'
import type { SclTest } from '@/v2019C1/test'

const SUBSCRIBER = '//default:IED[@name="S"]'
const REPORT_CONTROL = '//default:IED[@name="P"]//default:ReportControl[@name="rcb"]'
const GOOSE_CONTROL = '//default:IED[@name="P"]//default:GSEControl[@name="gcb"]'

/**
 * What a fix publisher takes depends on whose it is: the owner of an IED is the project whose Header id it names, the
 * project holding the IED when it names none. The importing project adds clients to its report control blocks; the
 * project that exported it does not.
 */
describe('subscribe - a report on a fix publisher, the importing project and the owner', () => {
	const testCases: SclTest.TestCases<SubscribeTestCase> = {
		'P is fix and owned by another project, rcb holds a RptEnabled max 2 → bound, a ClientLN appended in it':
			{
				sourceXml: subscribePublisherFixImporterReport,
				extRef: 'ext-report',
				controlBlock: RCB,
				result: {
					bound: ['ext-report'],
					registrations: [{ element: 'new ClientLN', effect: 'created' }],
				},
				expectedQueries: [
					`${SUBSCRIBER}//default:ExtRef[@intAddr="r1"][@serviceType="Report"][@srcCBName="rcb"]`,
					`${REPORT_CONTROL}/default:RptEnabled[@max="2"]/default:ClientLN[@iedName="S"][@apRef="AP1"][@lnClass="IHMI"][@lnInst="1"]`,
				],
			},
		'P is fix and owned by another project, rcb-none has no RptEnabled → refused publisher-eng-right-fix, nothing written':
			{
				sourceXml: subscribePublisherFixImporterReport,
				extRef: 'ext-report',
				controlBlock: RCB_NONE,
				refused: 'publisher-eng-right-fix',
				expectedQueries: [
					`${SUBSCRIBER}//default:ExtRef[@intAddr="r1"][not(@srcCBName or @serviceType)]`,
				],
				unexpectedQueries: ['//default:ReportControl[@name="rcb-none"]/default:RptEnabled'],
			},
		'P is fix and owned by this project (no owner, the Header id is the default) → refused publisher-owner-fix, nothing written':
			{
				sourceXml: subscribePublisherFixOwnerReport,
				extRef: 'ext-report',
				controlBlock: RCB,
				refused: 'publisher-owner-fix',
				expectedQueries: [
					`${SUBSCRIBER}//default:ExtRef[@intAddr="r1"][not(@srcCBName or @serviceType)]`,
				],
				unexpectedQueries: [`${REPORT_CONTROL}//default:ClientLN`],
			},
	}

	runSubscribeCases({ testCases })
})

describe('subscribe - a registration to widen in a fix publisher', () => {
	const testCases: SclTest.TestCases<SubscribeTestCase> = {
		'P is fix, S registered for GGIO2 only and ext-new-1 of GGIO1 subscribed → refused publisher-eng-right-fix, the IEDName stays as it is':
			{
				sourceXml: subscribePublisherFixWiden,
				extRef: 'ext-new-1',
				controlBlock: GCB,
				refused: 'publisher-eng-right-fix',
				expectedQueries: [
					`${GOOSE_CONTROL}/default:IEDName[.="S"][@lnClass="GGIO"][@lnInst="2"]`,
					`${SUBSCRIBER}//default:ExtRef[@intAddr="in1"][not(@srcCBName or @serviceType)]`,
				],
			},
	}

	runSubscribeCases({ testCases })
})
