import { applyCopy, keyOf, ref, reportCopy } from './copy-helpers'
import rolesXml from './fixtures/a-function-in-roles.xml?raw'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { CopyCase } from './copy-helpers.types'
import type { Resolution } from '@/v2019C1/extensions/lifecycle/contract.types'
import type { SclTest } from '@/v2019C1/test'

// a-function-in-roles.xml: S1/VL1/B1 holds R (r, allocating F1 and F3) and F1 (f1); B2 lies outside B1.

const F1_TO_B2: CopyCase = { verb: 'fsd', ref: ref('Function', 'f1'), anchor: ref('Bay', 'b2') }

/** The consumer asks for a new role in place of R. */
const R_CREATED: Resolution = { mappings: new Map([['r', { create: { name: 'R9' } }]]) }

// A copied function joins the roles allocating the original: it creates none. A choice creating one is refused by the
// report.
describe('fsd copy - a role created for the copy, reported', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		// R allocates F1; B2 is outside B1, so R's row is a choice
		'F1 to B2, R to be created as R9 → OPTION_NOT_AVAILABLE': { sourceXml: rolesXml },
	}

	async function act({ source }: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<void> {
		const refused = reportCopy({ document: source, copy: F1_TO_B2, resolution: R_CREATED }).then(
			() => 'reported',
			keyOf,
		)
		await expect(refused).resolves.toBe('OPTION_NOT_AVAILABLE')
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// The apply refuses the same choice, nothing written.
describe('fsd copy - a role created for the copy, applied', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		// R allocates F1; B2 is outside B1, so R's row is a choice
		'F1 to B2, R to be created as R9 → OPTION_NOT_AVAILABLE, nothing written': {
			sourceXml: rolesXml,
			unexpectedQueries: [
				'//default:Bay[@name="B2"]/default:Function[@name="F1"]',
				'//v2019C1:AllocationRole[@name="R9"]',
			],
		},
	}

	async function act({
		source,
	}: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<SclTest.ActResult> {
		await expect(
			applyCopy({ document: source, copy: F1_TO_B2, resolution: R_CREATED }),
		).resolves.toBe('OPTION_NOT_AVAILABLE')
		return { assertOn: 'source' }
	}

	runSclTestCases.withExport({ testCases, act })
})
