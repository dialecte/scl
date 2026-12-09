import { applyCopyFrom } from './copy-helpers'
import ldNameSourceXml from './fixtures/a-source-p1-subscribing-p2-by-block-uuid-in-ldname-y.scd.xml?raw'
import sourceXml from './fixtures/a-source-p1-subscribing-p2-by-block-uuid.scd.xml?raw'
import renamedTargetXml from './fixtures/a-target-holding-the-fixed-publisher-renamed-p2b.scd.xml?raw'
import fixedTargetXml from './fixtures/a-target-holding-the-publisher-p2-fixed-under-an-ldname.scd.xml?raw'
import { decideFamilies, iedCopyOf, iedNamed } from './ied-copy-helpers'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { SclTest } from '@/v2019C1/test'

// Guard of the cross-document fallback: the supervision of a block that cannot register the copy is cleared with its input,
// whatever the target calls the IED or the logical device holding the block (same uuids, the block fixed). The source's
// supervision value names the IED and device of the source.

const P1_IN_TARGET = iedNamed('P1')
const P1_FROM_SOURCE = { ...iedCopyOf('p1'), anchor: { tagName: 'SCL', id: 'target' } } as const

describe('ied copy corrections - a supervision of a fixed block, the IED or device renamed in the target', () => {
	type FollowCase = SclTest.BaseXmlTestCase & { targetXml: string }

	const testCases: SclTest.TestCases<FollowCase> = {
		'P1 into a target holding the fixed block of P2 under the IED name P2b, inputs kept → the input dropped to its address, the supervision cleared, its logical node stays':
			{
				sourceXml,
				targetXml: renamedTargetXml,
				expectedQueries: [
					`${P1_IN_TARGET}//default:ExtRef[@intAddr="in2"][not(@iedName)]`,
					`${P1_IN_TARGET}//default:LN[@lnClass="LGOS"][@inst="1"]`,
				],
				unexpectedQueries: [`${P1_IN_TARGET}//default:Val[.="P2LD0/LLN0.gcb2"]`],
			},
		'P1 into a target holding the fixed block of the device Y under the device name X, the value naming Y, inputs kept → the input dropped to its address, the supervision cleared, its logical node stays':
			{
				sourceXml: ldNameSourceXml,
				targetXml: fixedTargetXml,
				expectedQueries: [
					`${P1_IN_TARGET}//default:ExtRef[@intAddr="in2"][not(@iedName)]`,
					`${P1_IN_TARGET}//default:LN[@lnClass="LGOS"][@inst="1"]`,
				],
				unexpectedQueries: [`${P1_IN_TARGET}//default:Val[.="Y/LLN0.gcb2"]`],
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
