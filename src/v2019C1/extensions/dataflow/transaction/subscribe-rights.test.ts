import { GCB, runSubscribeCases } from './__tests__/subscribe-cases'
import subscribePublisherFix from './fixtures/subscribe/subscribe-publisher-fix.xml?raw'
import subscribeSubscriberFix from './fixtures/subscribe/subscribe-subscriber-fix.xml?raw'

import { describe } from 'vitest'

import type { SubscribeTestCase } from './__tests__/subscribe-cases'
import type { SclTest } from '@/v2019C1/test'

const GOOSE_CONTROL = '//default:IED[@name="P"]//default:GSEControl[@name="gcb"]'

/** An IED whose engineering right is fix is never written. */
describe('subscribe - an IED whose engineering right is fix', () => {
	const testCases: SclTest.TestCases<SubscribeTestCase> = {
		'S engRight fix, its ExtRef given → refused eng-right-fix, nothing written': {
			sourceXml: subscribeSubscriberFix,
			extRef: 'ext-general',
			controlBlock: GCB,
			refused: 'eng-right-fix',
			expectedQueries: [
				'//default:IED[@name="S"]//default:ExtRef[@intAddr="in1"][not(@srcCBName or @serviceType)]',
			],
			unexpectedQueries: [`${GOOSE_CONTROL}/default:IEDName`],
		},
		'P engRight fix and S registered already, ext-s given → bound, nothing written in P': {
			sourceXml: subscribePublisherFix,
			extRef: 'ext-s',
			controlBlock: GCB,
			result: { bound: ['ext-s'] },
			expectedQueries: [
				'//default:IED[@name="S"]//default:ExtRef[@srcCBName="gcb"][@serviceType="GOOSE"]',
				`${GOOSE_CONTROL}/default:IEDName[.="S"]`,
			],
			unexpectedQueries: [`${GOOSE_CONTROL}/default:IEDName[2]`],
		},
		'P engRight fix and T not registered, ext-t given → bound, the IEDName T added in the free instance of P':
			{
				sourceXml: subscribePublisherFix,
				extRef: 'ext-t',
				controlBlock: GCB,
				result: {
					bound: ['ext-t'],
					registrations: [{ element: 'new IEDName', effect: 'created' }],
				},
				expectedQueries: [`${GOOSE_CONTROL}/default:IEDName[.="T"]`],
			},
	}

	runSubscribeCases({ testCases })
})
