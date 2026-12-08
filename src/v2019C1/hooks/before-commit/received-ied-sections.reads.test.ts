import receivedIedsInSubstationAndCommunication from './fixtures/received-ieds-in-substation-and-communication.xml?raw'
import { receivedIedSections } from './received-ied-sections'

import { toRawRecord, widen } from '@dialecte/core/helpers'
import { expect } from 'vitest'

import { updatedOperation, withAttributeValues } from '@/v2019C1/hooks/shared'
import { runSclTestCases } from '@/v2019C1/test'
import { countDocumentQueryReads } from '@/v2019C1/test/count-query-reads'

import type { ReleasedLNodeBinding } from './release-deleted-logical-nodes.types'
import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

const FIXTURE = { sourceXml: receivedIedsInSubstationAndCommunication }

/** The stored record of an element of the fixture, as an operation names it. */
async function readRaw(params: {
	source: SclTest.ActParams<SclTest.BaseXmlTestCase>['source']
	ref: Scl.Ref<Scl.ElementsOf>
}): Promise<Scl.RawRecord<Scl.ElementsOf>> {
	const record = await params.source.query.getRecord(params.ref)
	if (!record) throw new Error(`${params.ref.id} is in the fixture`)
	return toRawRecord(widen(record)) as Scl.RawRecord<Scl.ElementsOf>
}

// received-ieds-in-substation-and-communication.xml: B1 and W1 hold the LN links and addresses of the received F and X.
// A commit writing no LNode and nothing of a ConnectedAP reads nothing for them.
runSclTestCases.withoutExport({
	testCases: {
		"B1's desc changed → nothing read, nothing refused": FIXTURE,
	},
	act: async ({ source }) => {
		const oldRecord = await readRaw({ source, ref: { tagName: 'Bay', id: 'b1' } })
		const operation = updatedOperation(
			oldRecord,
			withAttributeValues(oldRecord.attributes, [{ name: 'desc', value: 'feeder' }]),
		)
		const counting = countDocumentQueryReads(source.query)
		const result = await receivedIedSections({
			plan: {
				query: counting.query,
				operations: [operation],
				staged: new Map(),
				state: {},
				collect: false,
			},
			writes: { pending: new Map(), gone: new Set() },
		})
		expect(result.operations).toEqual([])
		expect(result.refusals ?? []).toEqual([])
		expect(counting.calls()).toEqual([])
	},
})

/** A record of the operations given, written under a parent of the tag given, as no store holds it. */
function writtenUnder(params: {
	tagName: string
	parent: Scl.Ref<Scl.ElementsOf>
	namespace: Scl.RawRecord<Scl.ElementsOf>['namespace']
}): Scl.RawRecord<Scl.ElementsOf> {
	const { tagName, parent, namespace } = params
	return {
		id: `written-${tagName}`,
		tagName,
		namespace,
		attributes: [],
		value: 'written',
		parent,
		children: [],
	} as unknown as Scl.RawRecord<Scl.ElementsOf>
}

// A Val or a Private carries a tag an LNode or a ConnectedAP may hold; written under a DAI or an IED, which neither may
// hold, it sits in no LN link nor address: no parent is read for it.
runSclTestCases.withoutExport({
	testCases: {
		'a Val under a DAI and a Private under S written → no parent read, nothing refused': FIXTURE,
	},
	act: async ({ source }) => {
		const bay = await readRaw({ source, ref: { tagName: 'Bay', id: 'b1' } })
		const written = [
			writtenUnder({
				tagName: 'Val',
				parent: { tagName: 'DAI', id: 'a-dai' },
				namespace: bay.namespace,
			}),
			writtenUnder({
				tagName: 'Private',
				parent: { tagName: 'IED', id: 'ied-s' },
				namespace: bay.namespace,
			}),
		]
		const counting = countDocumentQueryReads(source.query)
		const result = await receivedIedSections({
			plan: {
				query: counting.query,
				operations: written.map((record) => ({
					status: 'created' as const,
					oldRecord: undefined,
					newRecord: record,
				})),
				staged: new Map(),
				state: {},
				collect: false,
			},
			writes: { pending: new Map(), gone: new Set() },
		})
		expect(result.refusals ?? []).toEqual([])
		// the received IEDs, read once for the commit (shared with the fix IED guard); no parent read
		expect(counting.calls().map((call) => call.method)).toEqual([
			'findByAttributes',
			'getRecordsByTagName',
		])
	},
})

/** The release of the LNode bound to X's XCBR1 as the release step lists it. */
const RELEASE_OF_X_LNODE: ReleasedLNodeBinding = {
	element: { tagName: 'LNode', id: 'lnode-x-uuid' },
	identity: {},
	from: {
		iedName: 'X',
		ldInst: 'LD0',
		prefix: '',
		lnClass: 'XCBR',
		lnInst: '1',
		lnUuid: 'x-xcbr1-uuid',
	},
	to: { iedName: 'X', ldInst: 'LD0', prefix: '', lnClass: 'XCBR', lnInst: '1' },
}

// An earlier step releasing the LNode bound to X by its lnUuid: that write is taken back and listed with its step, and
// the release is no longer listed.
runSclTestCases.withoutExport({
	testCases: {
		"a step releasing the LNode bound to X's XCBR1 → taken back and listed with the step": FIXTURE,
	},
	act: async ({ source }) => {
		const lnode = await readRaw({ source, ref: { tagName: 'LNode', id: 'lnode-x-uuid' } })
		const release = updatedOperation(
			lnode,
			withAttributeValues(lnode.attributes, [{ name: 'lnUuid', value: undefined }]),
		)
		const result = await receivedIedSections({
			plan: {
				query: source.query,
				operations: [],
				staged: new Map([['releasedLNodes', [release]]]),
				state: { released: [RELEASE_OF_X_LNODE] },
				collect: false,
			},
			writes: { pending: new Map([[lnode.id, release.newRecord!]]), gone: new Set() },
		})
		expect(result.refusals ?? []).toEqual([])
		expect([...(result.withdrawn?.get('releasedLNodes') ?? [])]).toEqual(['lnode-x-uuid'])
		expect(result.state?.released).toEqual([])
		expect(result.state?.fixedKept).toEqual([
			{
				ied: { tagName: 'IED', id: 'ied-x', name: 'X' },
				record: { tagName: 'LNode', id: 'lnode-x-uuid' },
				status: 'updated',
				step: 'releasedLNodes',
			},
		])
	},
})

// An earlier step deleting the IP of X's address (an emptied container pruned, say): that write is taken back and listed
// with its step.
runSclTestCases.withoutExport({
	testCases: {
		"a step deleting the IP of X's address → taken back and listed with the step": FIXTURE,
	},
	act: async ({ source }) => {
		const ip = await readRaw({ source, ref: { tagName: 'P', id: 'p-x-ip' } })
		const prune: Scl.Operation = { status: 'deleted', oldRecord: ip, newRecord: undefined }
		const result = await receivedIedSections({
			plan: {
				query: source.query,
				operations: [],
				staged: new Map([['emptiedContainers', [prune]]]),
				state: {},
				collect: false,
			},
			writes: { pending: new Map(), gone: new Set([ip.id]) },
		})
		expect(result.refusals ?? []).toEqual([])
		expect([...(result.withdrawn?.get('emptiedContainers') ?? [])]).toEqual(['p-x-ip'])
		expect(result.state?.fixedKept).toEqual([
			{
				ied: { tagName: 'IED', id: 'ied-x', name: 'X' },
				record: { tagName: 'P', id: 'p-x-ip' },
				status: 'deleted',
				step: 'emptiedContainers',
			},
		])
	},
})

// An LNode written naming no IED but X's XCBR1 by its lnUuid (the import and the naming step name such an LNode by its
// logical node; the step judges the write as given): bound to X by uuid, refused, one uuid lookup for its IED.
runSclTestCases.withoutExport({
	testCases: {
		"an LNode named None created, its lnUuid naming X's XCBR1 → refused on the LNode, X": FIXTURE,
	},
	act: async ({ source }) => {
		const bay = await readRaw({ source, ref: { tagName: 'Bay', id: 'b1' } })
		const lnode = {
			id: 'lnode-new',
			tagName: 'LNode',
			namespace: bay.namespace,
			attributes: [
				{ name: 'iedName', value: 'None' },
				{ name: 'lnClass', value: 'XCBR' },
				{ name: 'lnInst', value: '' },
				{ name: 'lnUuid', value: 'x-xcbr1-uuid' },
			],
			value: '',
			parent: { tagName: bay.tagName, id: bay.id },
			children: [],
		} as unknown as Scl.RawRecord<Scl.ElementsOf>
		const result = await receivedIedSections({
			plan: {
				query: source.query,
				operations: [{ status: 'created', oldRecord: undefined, newRecord: lnode }],
				staged: new Map(),
				state: {},
				collect: true,
			},
			writes: { pending: new Map(), gone: new Set() },
		})
		expect(result.refusals?.map((refusal) => [refusal.key, refusal.meta])).toEqual([
			[
				'LNODE_BINDING_FIXED',
				{
					ied: { tagName: 'IED', id: 'ied-x', name: 'X' },
					record: { tagName: 'LNode', id: 'lnode-new' },
					status: 'created',
				},
			],
		])
	},
})

// The same LNode, read counted: its lnUuid is looked up once per tag tried (LN holds it), and X's XCBR1 is placed in X
// by the guard's IED section (its root and one read below it), with no ancestor read and no read per received IED.
runSclTestCases.withoutExport({
	testCases: {
		"an LNode named None created, its lnUuid naming X's XCBR1 → one uuid lookup, no ancestor read":
			FIXTURE,
	},
	act: async ({ source }) => {
		const bay = await readRaw({ source, ref: { tagName: 'Bay', id: 'b1' } })
		const lnode = {
			id: 'lnode-new',
			tagName: 'LNode',
			namespace: bay.namespace,
			attributes: [
				{ name: 'iedName', value: 'None' },
				{ name: 'lnClass', value: 'XCBR' },
				{ name: 'lnInst', value: '' },
				{ name: 'lnUuid', value: 'x-xcbr1-uuid' },
			],
			value: '',
			parent: { tagName: bay.tagName, id: bay.id },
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
		expect(result.refusals?.map((refusal) => refusal.key)).toEqual(['LNODE_BINDING_FIXED'])
		// the received IEDs (and the Header), the lnUuid among the LNs, then the IED section
		expect(counting.calls().map((call) => call.method)).toEqual([
			'findByAttributes',
			'getRecordsByTagName',
			'findByAttributes',
			'getRecord',
			'findDescendants',
		])
	},
})
