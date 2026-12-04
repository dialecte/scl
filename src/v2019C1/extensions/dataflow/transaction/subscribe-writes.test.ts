import { GCB, RCB, runSubscribeCases } from './__tests__/subscribe-cases'
import subscribeGooseNoIedNameByAddress from './fixtures/subscribe/subscribe-goose-no-ied-name-by-address.xml?raw'
import subscribeGooseNoIedNameWholeObject from './fixtures/subscribe/subscribe-goose-no-ied-name-whole-object.xml?raw'
import subscribeGooseNoIedName from './fixtures/subscribe/subscribe-goose-no-ied-name.xml?raw'
import subscribeGooseTwoAccessPoints from './fixtures/subscribe/subscribe-goose-two-access-points.xml?raw'
import subscribeReportLnUuid from './fixtures/subscribe/subscribe-report-ln-uuid.xml?raw'

import { describe } from 'vitest'

import type { SubscribeTestCase } from './__tests__/subscribe-cases'
import type { SclTest } from '@/v2019C1/test'

const SUBSCRIBER = '//default:IED[@name="S"]'
const GOOSE_CONTROL = '//default:IED[@name="P"]//default:GSEControl[@name="gcb"]'
const REPORT_CONTROL = '//default:IED[@name="P"]//default:ReportControl[@name="rcb"]'

/** What a subscribe writes beside the service and the names of the control block. */
describe('subscribe - the details of what is written', () => {
	const testCases: SclTest.TestCases<SubscribeTestCase> = {
		'ext-general names its logical node by uuid and no IED → the iedName P written with the logical node address of its data-set entry, the data kept':
			{
				sourceXml: subscribeGooseNoIedName,
				extRef: 'ext-general',
				controlBlock: GCB,
				withCompanions: false,
				result: {
					bound: ['ext-general'],
					registrations: [{ element: 'new IEDName', effect: 'created' }],
				},
				expectedQueries: [
					`${SUBSCRIBER}//default:ExtRef[@intAddr="in1"][@iedName="P"][@ldInst="LD0"][@lnClass="PTOC"][@lnInst="1"][@doName="Op"][@daName="general"][not(@prefix)][@serviceType="GOOSE"][@srcCBName="gcb"]`,
				],
			},
		'ext-general names its logical node by address with an empty prefix and no IED → it reads the entry of its data set, the iedName P written':
			{
				sourceXml: subscribeGooseNoIedNameByAddress,
				extRef: 'ext-general',
				controlBlock: GCB,
				withCompanions: false,
				result: {
					bound: ['ext-general'],
					registrations: [{ element: 'new IEDName', effect: 'created' }],
				},
				expectedQueries: [
					`${SUBSCRIBER}//default:ExtRef[@intAddr="in1"][@iedName="P"][@ldInst="LD0"][@lnClass="PTOC"][@lnInst="1"][@doName="Op"][@serviceType="GOOSE"][@srcCBName="gcb"]`,
				],
			},
		'ext-general names the whole data object Op and no IED, its entry names the attribute general → the iedName P written, the ExtRef still names no daName':
			{
				sourceXml: subscribeGooseNoIedNameWholeObject,
				extRef: 'ext-general',
				controlBlock: GCB,
				withCompanions: false,
				result: {
					bound: ['ext-general'],
					registrations: [{ element: 'new IEDName', effect: 'created' }],
				},
				expectedQueries: [
					`${SUBSCRIBER}//default:ExtRef[@intAddr="in1"][@iedName="P"][@doName="Op"][not(@daName)][@srcCBName="gcb"]`,
				],
			},
		'S connected by AP1 on another subnetwork, AP2 and AP3 on the one of P → the IEDName names AP2, the first on the subnetwork of P':
			{
				sourceXml: subscribeGooseTwoAccessPoints,
				extRef: 'ext-general',
				controlBlock: GCB,
				withCompanions: false,
				result: {
					bound: ['ext-general'],
					registrations: [{ element: 'new IEDName', effect: 'created' }],
				},
				expectedQueries: [`${GOOSE_CONTROL}/default:IEDName[.="S"][@apRef="AP2"]`],
			},
		'the logical node IHMI1 of S holds a uuid → the ClientLN carries it as its lnUuid': {
			sourceXml: subscribeReportLnUuid,
			extRef: 'ext-report',
			controlBlock: RCB,
			result: {
				bound: ['ext-report'],
				registrations: [{ element: 'new ClientLN', effect: 'created' }],
			},
			expectedQueries: [
				`${REPORT_CONTROL}/default:RptEnabled/default:ClientLN[@iedName="S"][@lnUuid="a6000000-0000-4000-8000-000000000003"]`,
			],
		},
	}

	runSubscribeCases({ testCases })
})
