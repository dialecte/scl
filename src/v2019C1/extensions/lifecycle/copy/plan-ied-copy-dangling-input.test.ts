import sourceXml from '../integration/copy/fixtures/a-source-p1-subscribing-a-p2-the-file-lacks.scd.xml?raw'
import targetXml from '../integration/copy/fixtures/a-target-holding-the-publisher-p2.scd.xml?raw'
import { planIedCopy } from './plan-ied-copy'

import { describe, expect } from 'vitest'

import { readAttribute } from '@/v2019C1/helpers'
import { runSclTestCases } from '@/v2019C1/test'

import type { IedCopyPlan } from './plan-ied-copy.types'
import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

// The source: P1 subscribes gcb2 of a P2 the file does not hold (a dangling input, kept by names only: no block uuid) and
// supervises gcb2. The target holds P2 and its gcb2.

const TARGET_ROOT = { tagName: 'SCL', id: 'target' } as const satisfies Scl.Ref<'SCL'>
const P1: Scl.Ref<'IED'> = { tagName: 'IED', id: 'p1' }

// One decision for an input and the supervision of the block it names: both present in the target, both kept.
describe('planIedCopy - an input naming a publisher the source lacks, held by the target', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		'P1 into a target holding P2, inputs kept, the input naming a P2 the source lacks → the input and the supervision of gcb2 present, both kept':
			{ sourceXml, targetXml },
	}

	async function act({
		source,
		target,
	}: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const [input] = await source.query.getRecordsByTagName('ExtRef')
		expect(
			input && readAttribute({ record: input, name: 'srcCBUuid', defaults: 'none' }),
		).toBeFalsy()
		const plan = await planIedCopy(target.query, {
			sourceQuery: source.query,
			ref: P1,
			anchor: TARGET_ROOT,
			decisions: new Map([['outside-references:input', 'accept']]),
		})
		expect(describePlan(plan)).toEqual(['input:present:keep', 'supervision:present:keep'])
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
