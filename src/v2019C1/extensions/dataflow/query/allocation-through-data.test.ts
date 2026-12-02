import { assertParity } from './__tests__/assert-parity'
import mappedXml from './fixtures/signals-naming-data-mapped-logical-nodes.xml?raw'
import { ofControlRef } from './of-control-ref'
import { ofSourceRef } from './of-source-ref'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { DanglingLink, SpecifiedDataflow } from '../dataflow.types'
import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

type Allocation = SpecifiedDataflow['specification']['allocation']

/** The signal, its two IEDs (by record id, `undefined` for none), the allocation and the broken links it lists. */
type TestCase = SclTest.BaseXmlTestCase & {
	signal: Scl.Ref<'SourceRef' | 'ControlRef'>
	holder: string | undefined
	other: string | undefined
	allocation: Allocation
	dangling?: DanglingLink[]
}

/** The fixture holds mapped uuids naming nothing on purpose. */
const BROKEN_ON_PURPOSE = 'the fixture holds DOS naming no logical node, to be listed as dangling'

const B1 = 'ied-b1'
const P1 = 'ied-p1'
const P2 = 'ied-p2'
const SPECIFICATION_IED = 'ied-s'

function sourceRef(id: string): Scl.Ref<'SourceRef'> {
	return { tagName: 'SourceRef', id }
}

/** A case reading `signal` of the fixture. */
function reads(params: Omit<TestCase, 'sourceXml'>): TestCase {
	return { sourceXml: mappedXml, allowIncoherentReferences: BROKEN_ON_PURPOSE, ...params }
}

async function dataflowOf(params: {
	source: SclTest.ActParams<TestCase>['source']
	signal: Scl.Ref<'SourceRef' | 'ControlRef'>
}): Promise<SpecifiedDataflow> {
	const { source, signal } = params
	return signal.tagName === 'SourceRef'
		? ofSourceRef(source.query, { ref: signal as Scl.Ref<'SourceRef'> })
		: ofControlRef(source.query, { ref: signal as Scl.Ref<'ControlRef'> })
}

// The fixture holds a holder H bound to B1's GGIO1 with signals naming the logical nodes T1-T15 (assigned to no IED, or
// bound), whose DOS, SDS and DAS name the logical node implementing the data. The IED a side is allocated to is the one
// implementing the data the signal names, over the logical node's own binding; for a logical node assigned to no IED,
// the one IED all its data name.
describe('allocation - the data a signal names decides the IED of its other side', () => {
	const testCases: SclTest.TestCases<TestCase> = {
		'DOS Op naming a logical node of P1 → the other side is P1, inter-ied': reads({
			signal: sourceRef('sr-t1-opgen'),
			holder: B1,
			other: P1,
			allocation: 'inter-ied',
		}),
		'DOS Op naming a logical node of B1, the holder IED → same-ied': reads({
			signal: sourceRef('sr-t2'),
			holder: B1,
			other: B1,
			allocation: 'same-ied',
		}),
		'DAS general naming P2 under a DOS without mapping → P2': reads({
			signal: sourceRef('sr-t3'),
			holder: B1,
			other: P2,
			allocation: 'inter-ied',
		}),
		'DOS Op naming P1 holding a DAS general naming P2, the signal naming Op and general → the DAS, P2':
			reads({
				signal: sourceRef('sr-t4-opgen'),
				holder: B1,
				other: P2,
				allocation: 'inter-ied',
			}),
		'the same DOS, the signal naming Op only → the DOS, P1': reads({
			signal: sourceRef('sr-t4-op'),
			holder: B1,
			other: P1,
			allocation: 'inter-ied',
		}),
		'SDS phsA naming P2 under DOS PhV, the signal naming a data attribute below it → P2': reads({
			signal: sourceRef('sr-t5'),
			holder: B1,
			other: P2,
			allocation: 'inter-ied',
		}),
		'signal naming its data by the path qualifier only → the qualifier split by the data model decides, P1':
			reads({
				signal: sourceRef('sr-t1-path'),
				holder: B1,
				other: P1,
				allocation: 'inter-ied',
			}),
		'ControlRef naming the DOS Pos of a logical node mapped to P1 → inter-ied': reads({
			signal: { tagName: 'ControlRef', id: 'cr-pos' },
			holder: B1,
			other: P1,
			allocation: 'inter-ied',
		}),
		'logical node bound to P1 whose DOS Op names P2, the signal naming Op → the mapping of the data wins, P2':
			reads({
				signal: sourceRef('sr-t7-op'),
				holder: B1,
				other: P2,
				allocation: 'inter-ied',
			}),
		'the same logical node, the signal naming Tr that no DOS maps → its own binding, P1': reads({
			signal: sourceRef('sr-t7-tr'),
			holder: B1,
			other: P1,
			allocation: 'inter-ied',
		}),
		'DOS Op naming a logical node that does not exist → unallocated, the uuid listed': reads({
			signal: sourceRef('sr-t8'),
			holder: B1,
			other: undefined,
			allocation: 'unallocated',
			dangling: [
				{
					element: { tagName: 'DOS', id: 'dos-t8' },
					attribute: 'mappedLnUuid',
					value: 'uuid-missing',
				},
			],
		}),
		'DOS Op naming nothing holding a DAS naming P2 → the DAS decides, the broken DOS still listed':
			reads({
				signal: sourceRef('sr-t9'),
				holder: B1,
				other: P2,
				allocation: 'inter-ied',
				dangling: [
					{
						element: { tagName: 'DOS', id: 'dos-t9' },
						attribute: 'mappedLnUuid',
						value: 'uuid-missing',
					},
				],
			}),
		'DOS Op naming a logical node inside a vendor Private → unallocated, the uuid listed': reads({
			signal: sourceRef('sr-t10'),
			holder: B1,
			other: undefined,
			allocation: 'unallocated',
			dangling: [
				{
					element: { tagName: 'DOS', id: 'dos-t10' },
					attribute: 'mappedLnUuid',
					value: 'uuid-ln-vendor',
				},
			],
		}),
		'DOS Op naming its logical node by an absolute name → read by name, P1': reads({
			signal: sourceRef('sr-t11'),
			holder: B1,
			other: P1,
			allocation: 'inter-ied',
		}),
		'DOS Op naming by an absolute name a logical node that does not exist → unallocated, nothing listed':
			reads({
				signal: sourceRef('sr-t12'),
				holder: B1,
				other: undefined,
				allocation: 'unallocated',
			}),
		'DOS held by a vendor Private → ignored, unallocated': reads({
			signal: sourceRef('sr-t13'),
			holder: B1,
			other: undefined,
			allocation: 'unallocated',
		}),
		'logical node whose data map nothing → unallocated': reads({
			signal: sourceRef('sr-t15'),
			holder: B1,
			other: undefined,
			allocation: 'unallocated',
		}),
		'logical node with an lnUuid naming nothing → unallocated, the lnUuid listed': reads({
			signal: sourceRef('sr-t14'),
			holder: B1,
			other: undefined,
			allocation: 'unallocated',
			dangling: [
				{ element: { tagName: 'LNode', id: 't14' }, attribute: 'lnUuid', value: 'uuid-none' },
			],
		}),
		'logical node assigned to no IED, the signal naming a data no DOS maps → the one IED its data name, P1':
			reads({
				signal: sourceRef('sr-t1-tr'),
				holder: B1,
				other: P1,
				allocation: 'inter-ied',
			}),
		'holder assigned to no IED, its data all naming B1 → B1': reads({
			signal: sourceRef('sr-r2'),
			holder: B1,
			other: P1,
			allocation: 'inter-ied',
		}),
		'holder assigned to no IED, its data naming B1 and P2 → unallocated': reads({
			signal: sourceRef('sr-r3'),
			holder: undefined,
			other: P1,
			allocation: 'unallocated',
		}),
		'holder with an lnUuid naming nothing, its data naming B1 → unallocated, the lnUuid listed':
			reads({
				signal: sourceRef('sr-r4'),
				holder: undefined,
				other: P1,
				allocation: 'unallocated',
				dangling: [
					{ element: { tagName: 'LNode', id: 'r4' }, attribute: 'lnUuid', value: 'uuid-none' },
				],
			}),
		'holder assigned to B1 by its names, its data naming P2 → its names win, B1': reads({
			signal: sourceRef('sr-r5'),
			holder: B1,
			other: P1,
			allocation: 'inter-ied',
		}),
		'holder assigned to no IED, its data naming a specification IED only → that IED': reads({
			signal: sourceRef('sr-r6'),
			holder: SPECIFICATION_IED,
			other: P1,
			allocation: 'inter-ied',
		}),
		'holder assigned to no IED, its data naming P1 and a specification IED → unallocated, no IED preferred':
			reads({
				signal: sourceRef('sr-r7'),
				holder: undefined,
				other: P1,
				allocation: 'unallocated',
			}),
		'DAS cVal under SDS phsA naming P1, the signal naming cVal.mag.f → the DAS, its members ignored, P1':
			reads({
				signal: sourceRef('sr-t16'),
				holder: B1,
				other: P1,
				allocation: 'inter-ied',
			}),
		'broken DOS of the other side, an extRef uuid naming nothing → the signal link listed first, then the DOS':
			reads({
				signal: sourceRef('sr-t8-order'),
				holder: B1,
				other: undefined,
				allocation: 'unallocated',
				dangling: [
					{ element: sourceRef('sr-t8-order'), attribute: 'extRefUuid', value: 'uuid-no-ext-ref' },
					{
						element: { tagName: 'DOS', id: 'dos-t8' },
						attribute: 'mappedLnUuid',
						value: 'uuid-missing',
					},
				],
			}),
		'signal naming its own holder, whose lnUuid names nothing → the lnUuid listed once': reads({
			signal: sourceRef('sr-r4-self'),
			holder: undefined,
			other: undefined,
			allocation: 'unallocated',
			dangling: [
				{ element: { tagName: 'LNode', id: 'r4' }, attribute: 'lnUuid', value: 'uuid-none' },
			],
		}),
		'holder assigned to no IED, its only DOS naming a logical node by an absolute name → that IED':
			reads({
				signal: sourceRef('sr-r8'),
				holder: P1,
				other: P1,
				allocation: 'same-ied',
			}),
	}

	async function act({ source, testCase }: SclTest.ActParams<TestCase>): Promise<void> {
		const dataflow = await dataflowOf({ source, signal: testCase.signal })
		const { mappedIeds, allocation } = dataflow.specification
		expect({
			holder: mappedIeds.holder?.id,
			other: mappedIeds.other?.id,
			allocation,
		}).toEqual({ holder: testCase.holder, other: testCase.other, allocation: testCase.allocation })
		expect(dataflow.implementation.dangling).toEqual(testCase.dangling ?? [])
		await assertParity({ query: source.query, signal: testCase.signal })
	}

	runSclTestCases.withoutExport<TestCase>({ testCases, act })
})
