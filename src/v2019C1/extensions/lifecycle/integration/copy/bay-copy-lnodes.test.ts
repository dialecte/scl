import { B1_IN_VL1 } from './bay-copy-helpers.constants'
import { applyCopy, reportCopy } from './copy-helpers'
import lnodesXml from './fixtures/a-bay-holding-bound-lnodes.xml?raw'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { SsdCopyCase } from './copy-helpers.types'
import type { SclTest } from '@/v2019C1/test'

// a-bay-holding-bound-lnodes.xml: B1 holds four logical nodes bound to an IED: ln-bay under the Bay, ln-eq under QA1, ln-node
// under L1 and ln-fn under F1 (specified on S_IED). No IED travels with a copy of a Bay in this lot.

const COPY = '//default:Bay[@name="B1_1"]'

// A logical node serves one logical node of an IED: the copy of every logical node the Bay holds is released, wherever it sits,
// and the original stays bound.
describe('bay copy - the logical nodes it releases', () => {
	type ReleasedCase = SclTest.BaseXmlTestCase & { copy: SsdCopyCase }

	const testCases: SclTest.TestCases<ReleasedCase> = {
		// four logical nodes bound to P1 and S_IED, under the Bay, QA1, L1 and F1
		'B1 beside itself → the report lists the four logical nodes released, by their source element':
			{
				sourceXml: lnodesXml,
				copy: B1_IN_VL1,
			},
	}

	async function act({ testCase, source }: SclTest.ActParams<ReleasedCase>): Promise<void> {
		const released = reportCopy({ document: source, copy: testCase.copy }).then((report) =>
			(report.unbinds ?? []).map((unbind) => unbind.lnode.element.id).sort(),
		)
		await expect(released).resolves.toEqual(['ln-bay', 'ln-eq', 'ln-fn', 'ln-node'])
	}

	runSclTestCases.withoutExport({ testCases, act })
})

describe('bay copy - the logical nodes it releases, written', () => {
	type WrittenCase = SclTest.BaseXmlTestCase & { copy: SsdCopyCase }

	const testCases: SclTest.TestCases<WrittenCase> = {
		// under the Bay, under the equipment and under the node
		'B1 beside itself → the copies under the Bay, QA1 and L1 unassigned; the originals bound to P1':
			{
				sourceXml: lnodesXml,
				copy: B1_IN_VL1,
				expectedQueries: [
					`${COPY}/default:LNode[@lnInst="1"][@iedName="None"][not(@ldInst)][not(@lnUuid)]`,
					`${COPY}/default:ConductingEquipment[@name="QA1"]/default:LNode[@lnInst="2"][@iedName="None"][not(@lnUuid)]`,
					`${COPY}/default:ConnectivityNode[@name="L1"]/default:LNode[@lnInst="3"][@iedName="None"][not(@lnUuid)]`,
					'//default:Bay[@name="B1"]/default:LNode[@uuid="ln-bay"][@iedName="P1"][@lnUuid="p1-a"]',
					'//default:LNode[@uuid="ln-eq"][@iedName="P1"][@lnUuid="p1-b"]',
					'//default:LNode[@uuid="ln-node"][@iedName="P1"][@lnUuid="p1-c"]',
				],
			},
		// specified on S_IED
		'B1 beside itself → the copy of ln-fn unassigned, its specification IED removed; the original bound and specified':
			{
				sourceXml: lnodesXml,
				copy: B1_IN_VL1,
				expectedQueries: [
					`${COPY}/default:Function[@name="F1"]/default:LNode[@iedName="None"][not(@lnUuid)]`,
					'//default:LNode[@uuid="ln-fn"][@iedName="S_IED"][@lnUuid="s-d"]/default:Private/v2019C1:LNodeSpecNaming[@sIedName="S_IED"]',
				],
				unexpectedQueries: [`${COPY}//v2019C1:LNodeSpecNaming[@sIedName]`],
			},
		// no IED is copied
		'B1 beside itself → no IED copied': {
			sourceXml: lnodesXml,
			copy: B1_IN_VL1,
			// the Bay is copied, and the project holds the same two IEDs after as before
			expectedQueries: [COPY, '/default:SCL[count(default:IED)=2]'],
			unexpectedQueries: ['//default:IED[@name="P1_1"]', '//default:IED[@name="S_IED_1"]'],
		},
	}

	async function act({
		testCase,
		source,
	}: SclTest.ActParams<WrittenCase>): Promise<SclTest.ActResult> {
		await expect(applyCopy({ document: source, copy: testCase.copy })).resolves.toBe('committed')
		return { assertOn: 'source' }
	}

	runSclTestCases.withExport({ testCases, act })
})
