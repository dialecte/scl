import sourceXml from '../integration/copy/fixtures/a-source-p1-subscribing-p2-by-block-uuid.scd.xml?raw'
import targetXml from '../integration/copy/fixtures/a-target-holding-a-homonym-p2-under-other-uuids.scd.xml?raw'
import { planIedCopy } from './plan-ied-copy'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { IedCopyPlan } from './plan-ied-copy.types'
import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

// The source: P1 subscribes gcb2 of P2 by the block's uuid (input in2) and supervises it. The target holds a P2 of the same
// name under other uuids: it is not the block the source names, so nothing naming it is present there.

const TARGET_ROOT = { tagName: 'SCL', id: 'target' } as const satisfies Scl.Ref<'SCL'>
const P1: Scl.Ref<'IED'> = { tagName: 'IED', id: 'p1' }

// A supervision of a block the target holds follows the inputs; a block carrying a uuid is held when that uuid is in the
// target, whatever the name of the IED holding it.
describe('planIedCopy - a block of a homonym IED in the target', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		// inputs kept
		'P1 into a target holding a homonym P2 of other uuids, inputs kept → the input and the supervision of gcb2 absent, both reduced':
			{ sourceXml, targetXml },
	}

	async function act({
		source,
		target,
	}: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const plan = await planIedCopy(target.query, {
			sourceQuery: source.query,
			ref: P1,
			anchor: TARGET_ROOT,
			decisions: new Map([['outside-references:input', 'accept']]),
		})
		expect(describePlan(plan)).toEqual(['input:absent:reduce', 'supervision:absent:reduce'])
	}

	runSclTestCases.withoutExport({ testCases, act })
})

/** Each kind of reference of the plan, `family:class:action` once, sorted. */
function describePlan(plan: IedCopyPlan): string[] {
	return [
		...new Set(
			plan.references.map(
				({ family, class: classification, action }) => `${family}:${classification}:${action}`,
			),
		),
	].sort()
}
