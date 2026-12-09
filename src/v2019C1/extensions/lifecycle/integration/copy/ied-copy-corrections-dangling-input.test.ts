import { applyCopyFrom } from './copy-helpers'
import sourceXml from './fixtures/a-source-p1-subscribing-a-p2-the-file-lacks.scd.xml?raw'
import targetXml from './fixtures/a-target-holding-the-publisher-p2.scd.xml?raw'
import { decideFamilies, iedCopyOf, iedNamed } from './ied-copy-helpers'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { SclTest } from '@/v2019C1/test'

// The source: P1 subscribes gcb2 of a P2 the file lacks (names only) and supervises it.

const P1_IN_TARGET = iedNamed('P1')
const P1_FROM_SOURCE = { ...iedCopyOf('p1'), anchor: { tagName: 'SCL', id: 'target' } } as const

describe('ied copy corrections - a supervision following its input, from another document', () => {
	type FollowCase = SclTest.BaseXmlTestCase & { targetXml: string }

	const testCases: SclTest.TestCases<FollowCase> = {
		'P1 into a target holding P2, inputs kept, the input naming a P2 the source lacks → the input as written and registered on gcb2, the supervision of gcb2 kept':
			{
				sourceXml,
				targetXml,
				expectedQueries: [
					`${P1_IN_TARGET}//default:ExtRef[@intAddr="in2"][@iedName="P2"][@srcCBName="gcb2"]`,
					`${P1_IN_TARGET}//default:LN[@lnClass="LGOS"][@inst="1"]//default:Val[.="P2LD0/LLN0.gcb2"]`,
					`${iedNamed('P2')}//default:GSEControl[@name="gcb2"]/default:IEDName[.="P1"]`,
				],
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
