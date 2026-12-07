import threeReceivedIedsAndAnOwnIed from './fixtures/three-received-ieds-and-an-own-ied.xml?raw'
import { receivedIedSections } from './received-ied-sections'

import { expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'
import { countDocumentQueryReads } from '@/v2019C1/test/count-query-reads'

import type { Scl } from '@/v2019C1/config'

// three-received-ieds-and-an-own-ied.xml: A, B and C are received; S is this project's. An LNode created naming S by
// name and its XCBR1 by lnUuid is looked up by its uuid: one lookup for the uuid, the IED section read at most once to
// place the logical node found, whatever the number of received IEDs; no IED's records read one by one, no ancestor
// read.
runSclTestCases.withoutExport({
	testCases: {
		"an LNode bound to S's XCBR1 by lnUuid created, three IEDs received → nothing refused, no read per received IED":
			{
				sourceXml: threeReceivedIedsAndAnOwnIed,
			},
	},
	act: async ({ source }) => {
		const bay = await source.query.getRecord({ tagName: 'Bay', id: 'b1' })
		if (!bay) throw new Error('b1 is in the fixture')
		const lnode = {
			id: 'lnode-new',
			tagName: 'LNode',
			namespace: bay.namespace,
			attributes: [
				{ name: 'iedName', value: 'S' },
				{ name: 'ldInst', value: 'LD0' },
				{ name: 'lnClass', value: 'XCBR' },
				{ name: 'lnInst', value: '1' },
				{ name: 'lnUuid', value: 's-xcbr1-uuid' },
			],
			value: '',
			parent: { tagName: 'Bay', id: 'b1' },
			children: [],
		} as unknown as Scl.RawRecord<Scl.ElementsOf>
		const counting = countDocumentQueryReads(source.query)
		const result = await receivedIedSections({
			plan: {
				query: counting.query,
				operations: [{ status: 'created', oldRecord: undefined, newRecord: lnode }],
				staged: new Map(),
				state: {},
				collect: true,
			},
			writes: { pending: new Map(), gone: new Set() },
		})
		expect(result.refusals ?? []).toEqual([])
		const methods = counting.calls().map((call) => call.method)
		expect(methods.filter((method) => method === 'findDescendants').length).toBeLessThanOrEqual(1)
		expect(methods.filter((method) => method.startsWith('findAncestors'))).toEqual([])
	},
})
