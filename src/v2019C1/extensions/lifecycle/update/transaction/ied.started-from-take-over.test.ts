import icdVersion2 from './fixtures/icd-p1-version-2-gaining-ptoc-ggio-and-lgos-2-dropping-ptrc.xml?raw'
import projectWestReadingItsBreaker from './fixtures/project-west-with-bay1-p1-reading-its-breaker-by-a-value-of-its-own.xml?raw'

import { describe, expect } from 'vitest'

import {
	importSource,
	onlyIed,
	projectRoot,
} from '@/v2019C1/extensions/lifecycle/apply/ied-placement-test-steps'
import { runSclTestCases } from '@/v2019C1/test'

import type { TakeOvers } from '@/v2019C1/extensions/lifecycle/contract.types'
import type { DiffReport } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'

// BAY1_P1's GGIO1 reads its breaker by a value of its own (BAY1_P1LD0/Q0XCBR1.Pos.q), one the system tool may set: the
// update keeps it unless the consumer takes version 2's over, which names the device TEMPLATE.
describe('tx.lifecycle.apply - an object reference value taken over from a new version of the ICD', () => {
	const testCases: SclTest.TestCases = {
		'BAY1_P1 reading its breaker by its own value, version 2 s value taken over → it names BAY1_P1LD0, not TEMPLATELD0':
			{
				// version 2's GGIO1 reads TEMPLATELD0/Q0XCBR1.Pos.stVal; BAY1_P1's GGIO1 (bay1-p1-ggio1) holds BAY1_P1LD0/Q0XCBR1.Pos.q
				sourceXml: icdVersion2,
				targetXml: projectWestReadingItsBreaker,
				expectedQueries: [
					'//default:IED[@name="BAY1_P1"]//default:LN[@lnClass="GGIO"][@uuid="b1000000-0000-4000-8000-00000000000b"]/default:DOI[@name="InRef1"]/default:DAI[@name="setSrcRef"][default:Val="BAY1_P1LD0/Q0XCBR1.Pos.stVal"]',
				],
			},
	}

	async function act(
		params: SclTest.ActParams<SclTest.BaseXmlTestCase>,
	): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const sourceQuery = await importSource({ project, xml: testCase.sourceXml, fileName: 'P1.icd' })
		const takeOver: TakeOvers = [{ element: { tagName: 'LN', id: 'bay1-p1-ggio1' } }]
		const lifecycle = {
			verb: 'ied',
			sourceQuery,
			ref: await onlyIed({ sourceQuery }),
			anchor: await projectRoot(target.query),
			targetInstance: { tagName: 'IED', id: 'bay1-p1' },
		} as const
		const report = await reportOrFail(
			target.query.lifecycle.report({ ...lifecycle, resolution: { takeOver } }),
		)
		await target.transaction(async function applyTheUpdate(tx) {
			// no group named: each at its suggested action
			await tx.lifecycle.apply({
				...lifecycle,
				report,
				resolution: { decisions: new Map(), takeOver },
			})
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

/** The report, or the case fails on the refusal it got instead. */
async function reportOrFail(reported: Promise<DiffReport>): Promise<DiffReport> {
	return reported.catch(function refused(error: unknown): never {
		return expect.fail(`the report was refused: ${String(error)}`)
	})
}
