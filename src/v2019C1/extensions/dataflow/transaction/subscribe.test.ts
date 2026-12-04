import { GCB, runSubscribeCases, SMV } from './__tests__/subscribe-cases'
import subscribeGoose from './fixtures/subscribe/subscribe-goose.xml?raw'
import subscribeSv from './fixtures/subscribe/subscribe-sv.xml?raw'

import { describe } from 'vitest'

import type { SubscribeTestCase } from './__tests__/subscribe-cases'
import type { SclTest } from '@/v2019C1/test'

const SUBSCRIBER = '//default:IED[@name="S"]'
const GOOSE_CONTROL = '//default:IED[@name="P"]//default:GSEControl[@name="gcb"]'
const SV_CONTROL = '//default:IED[@name="P"]//default:SampledValueControl[@name="smv"]'

/** The binding of an ExtRef to a GOOSE or sampled value control block of its publisher, and the subscriber it registers. */
describe('subscribe - the binding of an ExtRef to a control block', () => {
	const testCases: SclTest.TestCases<SubscribeTestCase> = {
		'ext-general with its companions → ext-general and ext-q bound, the service, the names and the uuids of gcb and of the publisher logical node written, one IEDName for S, confRev and data set untouched':
			{
				sourceXml: subscribeGoose,
				extRef: 'ext-general',
				controlBlock: GCB,
				result: {
					bound: ['ext-general', 'ext-q'],
					registrations: [{ element: 'new IEDName', effect: 'created' }],
				},
				expectedQueries: [
					`${SUBSCRIBER}//default:ExtRef[@intAddr="in1"][@iedName="P"][@doName="Op"][@daName="general"][@serviceType="GOOSE"][@srcLDInst="LD0"][@srcLNClass="LLN0"][@srcCBName="gcb"][@srcCBUuid="a6000000-0000-4000-8000-000000000002"][@lnUuid="a6000000-0000-4000-8000-000000000001"]`,
					`${SUBSCRIBER}//default:ExtRef[@intAddr="in2"][@serviceType="GOOSE"][@srcCBName="gcb"]`,
					`${GOOSE_CONTROL}[@confRev="10000"]/default:IEDName[.="S"][@apRef="AP1"]`,
				],
				unexpectedQueries: [
					`${SUBSCRIBER}//default:ExtRef[@srcPrefix or @srcLNInst or @pServT or @pLN or @pDA]`,
					`${GOOSE_CONTROL}/default:IEDName[2]`,
					'//default:DataSet[@name="DS1"]/default:FCDA[2]',
				],
			},
		'ext-general given withCompanions false → only ext-general bound, ext-q still unbound': {
			sourceXml: subscribeGoose,
			extRef: 'ext-general',
			controlBlock: GCB,
			withCompanions: false,
			result: {
				bound: ['ext-general'],
				registrations: [{ element: 'new IEDName', effect: 'created' }],
			},
			expectedQueries: [
				`${SUBSCRIBER}//default:ExtRef[@intAddr="in1"][@srcCBName="gcb"]`,
				`${SUBSCRIBER}//default:ExtRef[@intAddr="in2"][not(@srcCBName or @serviceType)]`,
			],
		},
		'ext-noaddr (no intAddr) → bound and kept without an intAddr': {
			sourceXml: subscribeGoose,
			extRef: 'ext-noaddr',
			controlBlock: GCB,
			result: {
				bound: ['ext-noaddr'],
				registrations: [{ element: 'new IEDName', effect: 'created' }],
			},
			expectedQueries: [
				`${SUBSCRIBER}//default:ExtRef[@srcCBName="gcb"][@serviceType="GOOSE"][not(@intAddr)]`,
			],
		},
		'ext-general subscribed to the sampled value control block smv → serviceType SMV, one IEDName for S, confRev untouched':
			{
				sourceXml: subscribeSv,
				extRef: 'ext-general',
				controlBlock: SMV,
				result: {
					bound: ['ext-general'],
					registrations: [{ element: 'new IEDName', effect: 'created' }],
				},
				expectedQueries: [
					`${SUBSCRIBER}//default:ExtRef[@serviceType="SMV"][@srcLDInst="LD0"][@srcLNClass="LLN0"][@srcCBName="smv"][@intAddr="in1"]`,
					`${SV_CONTROL}[@confRev="10000"]/default:IEDName[.="S"][@apRef="AP1"]`,
				],
			},
	}

	runSubscribeCases({ testCases })
})
