import { GCB, runSubscribeCases } from './__tests__/subscribe-cases'
import subscribeGooseOtherSubnetwork from './fixtures/subscribe/subscribe-goose-other-subnetwork.xml?raw'
import subscribeGooseRegistered from './fixtures/subscribe/subscribe-goose-registered.xml?raw'
import subscribeGooseWiden from './fixtures/subscribe/subscribe-goose-widen.xml?raw'
import subscribeNoApRef from './fixtures/subscribe/subscribe-no-ap-ref.xml?raw'

import { describe } from 'vitest'

import type { SubscribeTestCase } from './__tests__/subscribe-cases'
import type { SclTest } from '@/v2019C1/test'

const SUBSCRIBER = '//default:IED[@name="S"]'
const GOOSE_CONTROL = '//default:IED[@name="P"]//default:GSEControl[@name="gcb"]'

/** One registration per subscriber IED on a GOOSE control block: never a second, a narrower one widened, none written when the access point is open. */
describe('subscribe - the IEDName of the subscriber', () => {
	const testCases: SclTest.TestCases<SubscribeTestCase> = {
		'ext-q of GGIO1 subscribed, S already registered at its IED by an IEDName → no registration written':
			{
				sourceXml: subscribeGooseRegistered,
				extRef: 'ext-q',
				controlBlock: GCB,
				withCompanions: false,
				result: { bound: ['ext-q'] },
				expectedQueries: [`${GOOSE_CONTROL}/default:IEDName[.="S"][@apRef="AP1"]`],
				unexpectedQueries: [`${GOOSE_CONTROL}/default:IEDName[2]`],
			},
		'ext-general of GGIO1 subscribed, S registered for GGIO2 only → the IEDName is widened to the IED, its apRef kept':
			{
				sourceXml: subscribeGooseWiden,
				extRef: 'ext-new-1',
				controlBlock: GCB,
				result: {
					bound: ['ext-new-1'],
					registrations: [{ element: 'iedname-s-ggio2', effect: 'widened' }],
				},
				expectedQueries: [
					`${GOOSE_CONTROL}/default:IEDName[.="S"][@apRef="AP1"][not(@ldInst or @prefix or @lnClass or @lnInst)]`,
				],
				unexpectedQueries: [`${GOOSE_CONTROL}/default:IEDName[2]`],
			},
		'ext-new-2 of GGIO2 subscribed, S registered for GGIO2 → no registration written, the IEDName stays as it is':
			{
				sourceXml: subscribeGooseWiden,
				extRef: 'ext-new-2',
				controlBlock: GCB,
				result: { bound: ['ext-new-2'] },
				expectedQueries: [
					`${GOOSE_CONTROL}/default:IEDName[.="S"][@apRef="AP1"][@lnClass="GGIO"][@lnInst="2"]`,
					`${SUBSCRIBER}//default:ExtRef[@intAddr="in2"][@srcCBName="gcb"]`,
				],
			},
		'S has two access points and no Communication → the access point is to decide, nothing written':
			{
				sourceXml: subscribeNoApRef,
				extRef: 'ext-general',
				controlBlock: GCB,
				result: {
					mustDecide: [{ what: 'ap-ref', subscriber: 'ied-s', candidates: ['AP1', 'AP2'] }],
				},
				expectedQueries: [
					`${SUBSCRIBER}//default:ExtRef[@intAddr="in1"][not(@srcCBName or @serviceType)]`,
				],
				unexpectedQueries: [`${GOOSE_CONTROL}/default:IEDName`],
			},
		'S connected only to a subnetwork the publisher is not on → its access point is to decide, nothing written':
			{
				sourceXml: subscribeGooseOtherSubnetwork,
				extRef: 'ext-general',
				controlBlock: GCB,
				result: {
					mustDecide: [{ what: 'ap-ref', subscriber: 'ied-s', candidates: ['AP1'] }],
				},
				expectedQueries: [
					`${SUBSCRIBER}//default:ExtRef[@intAddr="in1"][not(@srcCBName or @serviceType)]`,
				],
				unexpectedQueries: [`${GOOSE_CONTROL}/default:IEDName`],
			},
	}

	runSubscribeCases({ testCases })
})
