import { GCB, runSubscribeCases } from './__tests__/subscribe-cases'
import subscribeRefusals from './fixtures/subscribe/subscribe-refusals.xml?raw'

import { describe } from 'vitest'

import type { SubscribeTestCase } from './__tests__/subscribe-cases'
import type { SclTest } from '@/v2019C1/test'

const SUBSCRIBER = '//default:IED[@name="S"]'
const GOOSE_CONTROL = '//default:IED[@name="P"]//default:GSEControl[@name="gcb"]'

/** The ExtRef of an internal address that names no control block. */
function unbound(intAddr: string): string[] {
	return [`${SUBSCRIBER}//default:ExtRef[@intAddr="${intAddr}"][not(@srcCBName)]`]
}

/** What cannot be bound is refused with its reason and nothing is written; one already bound to the control block is left as it is. */
describe('subscribe - the ExtRefs that cannot be bound', () => {
	const testCases: SclTest.TestCases<SubscribeTestCase> = {
		'ext-pservt expects SMV, gcb is a GSEControl → refused service-mismatch': {
			sourceXml: subscribeRefusals,
			extRef: 'ext-pservt',
			controlBlock: GCB,
			refused: 'service-mismatch',
			expectedQueries: unbound('p1'),
			unexpectedQueries: [`${GOOSE_CONTROL}/default:IEDName[2]`],
		},
		'ext-template holds an intAddr and an expected data object, no data → refused no-data': {
			sourceXml: subscribeRefusals,
			extRef: 'ext-template',
			controlBlock: GCB,
			refused: 'no-data',
			expectedQueries: [
				`${SUBSCRIBER}//default:ExtRef[@intAddr="t1"][not(@serviceType or @iedName)]`,
			],
		},
		'ext-not-in-set names Str, the data set of gcb holds Op only → refused data-not-in-data-set, the data set untouched':
			{
				sourceXml: subscribeRefusals,
				extRef: 'ext-not-in-set',
				controlBlock: GCB,
				refused: 'data-not-in-data-set',
				expectedQueries: unbound('n1'),
				unexpectedQueries: ['//default:DataSet[@name="DS1"]/default:FCDA[2]'],
			},
		'ext-poll is served by polling → refused poll': {
			sourceXml: subscribeRefusals,
			extRef: 'ext-poll',
			controlBlock: GCB,
			refused: 'poll',
			expectedQueries: [
				`${SUBSCRIBER}//default:ExtRef[@intAddr="l1"][@serviceType="Poll"][not(@srcCBName)]`,
			],
		},
		'ext-other-ied names the data of Q, gcb is P’s → refused not-the-publisher': {
			sourceXml: subscribeRefusals,
			extRef: 'ext-other-ied',
			controlBlock: GCB,
			refused: 'not-the-publisher',
			expectedQueries: unbound('o1'),
		},
		'ext-elsewhere is bound to gcb2, subscribed to gcb → refused already-bound, still bound to gcb2':
			{
				sourceXml: subscribeRefusals,
				extRef: 'ext-elsewhere',
				controlBlock: GCB,
				refused: 'already-bound',
				expectedQueries: [`${SUBSCRIBER}//default:ExtRef[@intAddr="e1"][@srcCBName="gcb2"]`],
			},
		'ext-same is bound to gcb, subscribed to gcb again → nothing changes, nothing registered': {
			sourceXml: subscribeRefusals,
			extRef: 'ext-same',
			controlBlock: GCB,
			result: {},
			expectedQueries: [`${SUBSCRIBER}//default:ExtRef[@intAddr="s1"][@srcCBName="gcb"]`],
			unexpectedQueries: [`${GOOSE_CONTROL}/default:IEDName[2]`],
		},
	}

	runSubscribeCases({ testCases })
})
