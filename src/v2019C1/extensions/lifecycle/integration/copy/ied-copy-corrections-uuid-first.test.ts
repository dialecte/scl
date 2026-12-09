import { applyCopyFrom } from './copy-helpers'
import sourceXml from './fixtures/a-source-p1-subscribing-p2-by-block-uuid.scd.xml?raw'
import targetXml from './fixtures/a-target-holding-a-homonym-p2-under-other-uuids.scd.xml?raw'
import { iedCopyOf, iedNamed } from './ied-copy-helpers'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { SclTest } from '@/v2019C1/test'

// A source block carrying a uuid is present when that uuid is in the target; a homonym publisher of other uuids is not.
// The source: P1 subscribes P2 through gcb2 (input in2) and supervises it (LGOS 1). The target holds a P2 of the same name.

const P1_IN_TARGET = iedNamed('P1')
const P1_FROM_SOURCE = { ...iedCopyOf('p1'), anchor: { tagName: 'SCL', id: 'target' } } as const

describe('ied copy corrections - a block named by its uuid', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		'P1 into a target holding a homonym P2 of other uuids → the input a placeholder keeping its address, the supervision of gcb2 cleared, its logical node stays':
			{
				sourceXml,
				targetXml,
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
	}: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		await expect(
			applyCopyFrom({
				target,
				sourceQuery: source.query,
				copy: P1_FROM_SOURCE,
			}),
		).resolves.toBe('committed')
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})
