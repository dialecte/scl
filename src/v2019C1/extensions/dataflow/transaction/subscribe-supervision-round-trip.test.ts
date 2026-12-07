import { GCB, SMV } from './__tests__/subscribe-cases'
import sv from './fixtures/subscribe/subscribe-supervision-sv.xml?raw'
import supervision from './fixtures/subscribe/subscribe-supervision.xml?raw'
import { subscribe } from './subscribe'
import { unsubscribe } from './unsubscribe'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { SclTest } from '@/v2019C1/test'

type RoundTripCase = SclTest.BaseXmlTestCase & {
	controlBlock: typeof GCB | typeof SMV
	/** The `setSrcRef` DAI that is assigned and cleared again, by `dev:db-id`. */
	dai: string
}

const SUBSCRIBER = '//default:IED[@name="S"]'
function REFERENCE(category: string) {
	return `${SUBSCRIBER}//default:LN[@lnClass="${category}"]/default:DOI/default:DAI[@name="setSrcRef"]`
}

/** The supervision a subscribe assigned is the one the unsubscribe of the same ExtRef clears: the DAI stays, empty. */
describe('subscribe - the supervision, inverse of unsubscribe', () => {
	const testCases: SclTest.TestCases<RoundTripCase> = {
		// S holds one free LGOS and a name plate with paramRev 1 on its LN0 and on the LGOS
		'GOOSE: ext-general subscribed then unsubscribed → its LGOS setSrcRef is empty again, paramRev raised by each step':
			{
				sourceXml: supervision,
				controlBlock: GCB,
				dai: 'dai-lgos1',
				expectedQueries: [
					`${REFERENCE('LGOS')}[not(default:Val)]`,
					`${SUBSCRIBER}//default:LN0/default:DOI[@name="NamPlt"]/default:DAI[@name="paramRev"]/default:Val[.="20001"]`,
				],
				unexpectedQueries: [`${REFERENCE('LGOS')}/default:Val`],
			},
		// S holds one free LSVS, a sampled value control block smv in P
		'SV: ext-general subscribed then unsubscribed → its LSVS setSrcRef is empty again': {
			sourceXml: sv,
			controlBlock: SMV,
			dai: 'dai-lsvs1',
			expectedQueries: [`${REFERENCE('LSVS')}[not(default:Val)]`],
			unexpectedQueries: [`${REFERENCE('LSVS')}/default:Val`],
		},
	}

	runSclTestCases.withExport<RoundTripCase>({
		testCases,
		act: async ({ source, testCase }) => {
			const extRef = { tagName: 'ExtRef', id: 'ext-general' } as const
			const ended = source.transaction(async (tx) => {
				const bound = await subscribe(tx, {
					extRef,
					controlBlock: testCase.controlBlock,
					withCompanions: false,
				})
				const unbound = await unsubscribe(tx, { extRefs: [extRef], withCompanions: false })
				return { assigned: bound.supervisions.assigned, cleared: unbound.supervisions }
			})
			await expect(ended).resolves.toEqual({
				assigned: [{ tagName: 'DAI', id: testCase.dai }],
				cleared: [{ tagName: 'DAI', id: testCase.dai }],
			})
		},
	})
})
