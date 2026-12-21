import { expectOneHistoryStep } from '../history/one-step-helpers'
import { B1_IN_VL1 } from './bay-copy-helpers.constants'
import { applyCopy } from './copy-helpers'
import { ref } from './copy-helpers'
import lnodesXml from './fixtures/a-bay-holding-bound-lnodes.xml?raw'
import iedsXml from './fixtures/a-bay-holding-ieds.xml?raw'

import { describe, expect } from 'vitest'

import { planCopyUnbinds } from '@/v2019C1/extensions/lifecycle/copy'
import { runSclTestCases } from '@/v2019C1/test'

import type { SsdCopyCase } from './copy-helpers.types'
import type { SclTest } from '@/v2019C1/test'

// What the Bay copy already did before its IEDs travelled, held by the paths E4b changes: no IED named releases every logical
// node and writes no IED, a planner told no IED travels releases every logical node, and a Bay pasted with its IEDs is one
// history step.

const COPY = '//default:Bay[@name="B1_1"]'

// a-bay-holding-ieds.xml: B1's logical nodes are bound to PA, PB and SH; PX and PZ serve nothing of B1.
describe('bay copy - no IED named', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		// B1 holds three logical nodes bound to PA, PB and SH
		'B1 with an empty copiedIeds → no IED written, the three logical nodes released': {
			sourceXml: iedsXml,
			expectedQueries: [
				'/default:SCL[count(default:IED)=5]',
				`${COPY}[count(default:LNode[@iedName="None"][not(@lnUuid)])=3]`,
			],
		},
	}

	async function act({
		source,
	}: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<SclTest.ActResult> {
		const copy: SsdCopyCase = { ...B1_IN_VL1, copiedIeds: [] }
		await expect(applyCopy({ document: source, copy })).resolves.toBe('committed')
		return { assertOn: 'source' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// a-bay-holding-bound-lnodes.xml: B1 holds ln-bay, ln-eq and ln-node bound to P1, and ln-fn bound to and specified on S_IED.
describe('planCopyUnbinds - no IED travels', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		// four logical nodes: three bound to P1, one to S_IED
		'an empty travellingIeds → the four logical nodes released': { sourceXml: lnodesXml },
	}

	async function act({ source }: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<void> {
		const tree = await source.query.any.getTree(ref('Bay', 'b1'))
		const unbinds = planCopyUnbinds({
			trees: tree ? [tree] : [],
			travellingIeds: new Set<string>(),
		})
		expect(unbinds.map((unbind) => unbind.lnode.element.id).sort()).toEqual([
			'ln-bay',
			'ln-eq',
			'ln-fn',
			'ln-node',
		])
	}

	runSclTestCases.withoutExport({ testCases, act })
})

const B1_WITH_PA_AND_PB: SsdCopyCase = {
	...B1_IN_VL1,
	copiedIeds: [ref('IED', 'pa'), ref('IED', 'pb')],
}

// The paste of a Bay and its IEDs is one transaction: one undo gives back the document from before.
describe('bay copy carrying IEDs - one history step', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		// PA and PB serve B1 alone
		'B1 with PA and PB → one step, undone in one': { sourceXml: iedsXml },
	}

	async function act({
		project,
		source,
	}: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<void> {
		const copy = B1_WITH_PA_AND_PB
		const checked = expectOneHistoryStep({
			project,
			document: source,
			async operate() {
				await expect(applyCopy({ document: source, copy })).resolves.toBe('committed')
			},
		})
		await expect(checked).resolves.toBeUndefined()
	}

	runSclTestCases.withoutExport({ testCases, act })
})
