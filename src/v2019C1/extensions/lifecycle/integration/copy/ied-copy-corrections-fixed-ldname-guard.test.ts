import { applyCopyFrom } from './copy-helpers'
import sourceXml from './fixtures/a-source-p1-subscribing-p2-by-block-uuid.scd.xml?raw'
import fixedTargetXml from './fixtures/a-target-holding-the-publisher-p2-fixed-under-an-ldname.scd.xml?raw'
import { decideFamilies, iedCopyOf, iedNamed } from './ied-copy-helpers'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { SclTest } from '@/v2019C1/test'

// Guard, green before the change: P1 subscribes gcb2 of P2 by its block uuid and supervises it; the target holds the same block
// (same uuids), fixed (it takes no registration), in a logical device with an ldName.

const P1_IN_TARGET = iedNamed('P1')
const P1_FROM_SOURCE = { ...iedCopyOf('p1'), anchor: { tagName: 'SCL', id: 'target' } } as const

describe('ied copy corrections - a supervision following its input, from another document', () => {
	type FollowCase = SclTest.BaseXmlTestCase & { targetXml: string }

	const testCases: SclTest.TestCases<FollowCase> = {
		'P1 into a target holding the block of P2 fixed, in a device with an ldName, inputs kept → the input dropped to its address, the supervision cleared, its logical node stays':
			{
				sourceXml: sourceXml,
				targetXml: fixedTargetXml,
				expectedQueries: [
					`${P1_IN_TARGET}//default:ExtRef[@intAddr="in2"][not(@iedName)]`,
					`${P1_IN_TARGET}//default:LN[@lnClass="LGOS"][@inst="1"]`,
				],
				unexpectedQueries: [`${P1_IN_TARGET}//default:Val[.="P2LD0/LLN0.gcb2"]`],
			},
	}

	async function act({
		source,
		target,
	}: SclTest.ActParams<FollowCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		await expect(
			applyCopyFrom({
				target,
				sourceQuery: source.query,
				copy: P1_FROM_SOURCE,
				decide: decideFamilies({ input: 'accept' }),
			}),
		).resolves.toBe('committed')
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})
