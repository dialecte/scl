import { applyCopyFrom, keyOf, ref, reportCopyFrom } from './copy-helpers'
import { COPY } from './copy-helpers.constants'
import lineageXml from './fixtures/a-function-and-an-application-with-lineage.xml?raw'
import functionXml from './fixtures/a-function-to-copy.xml?raw'
import holdingNothingXml from './fixtures/another-ssd-holding-nothing.xml?raw'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { CopyCase } from './copy-helpers.types'
import type { Scl } from '@/v2019C1/config'
import type { LifecycleReportParams } from '@/v2019C1/extensions/lifecycle/contract.types'
import type { SclTest } from '@/v2019C1/test'

// a-function-to-copy.xml: S1/VL1/B1 holds F1 (f1). a-function-and-an-application-with-lineage.xml: S1/VL1/B1 holds A5
// (template ta5, origin oa5) composing F5 (template tf5) and its XCBR5 (template tl5), F5's behaviour FB5 (origin ob5).
// another-ssd-holding-nothing.xml: another SSD of the project, S9/VL9 holding the empty bays B9 (t-b9) and B8 (t-b8).

const B9 = ref('Bay', 't-b9')
const B1 = ref('Bay', 'b1')
const VL9 = ref('VoltageLevel', 't-vl9')
const COPIES_IN_B9 = '//default:Bay[@name="B9"]'

// A copy reads another document of the project as it reads its own: the report and the apply take it.
describe('copy from another document - taken at its entry', () => {
	type TakenCase = SclTest.BaseXmlTestCase & { targetXml: string; copy: CopyCase }

	const testCases: SclTest.TestCases<TakenCase> = {
		'F1 from another document to its B9 → reported, no copy-not-offered': {
			sourceXml: functionXml,
			targetXml: holdingNothingXml,
			copy: { verb: 'fsd', ref: ref('Function', 'f1'), anchor: B9 },
		},
		'A5 from another document to its B9 → reported, no copy-not-offered': {
			sourceXml: lineageXml,
			targetXml: holdingNothingXml,
			copy: { verb: 'asd', ref: ref('Application', 'a5'), anchor: B9 },
		},
	}

	async function act({ testCase, source, target }: SclTest.ActParams<TakenCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const reported = reportCopyFrom({
			target,
			sourceQuery: source.query,
			copy: testCase.copy,
		}).then(() => 'reported', keyOf)
		await expect(reported).resolves.toBe('reported')
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// What a copy does not offer is still refused when it reads another document: the ssd verb.
describe('copy from another document - still refused at its entry', () => {
	type RefusedCase = SclTest.BaseXmlTestCase & { targetXml: string }

	const testCases: SclTest.TestCases<RefusedCase> = {
		'B1 copied with the ssd verb from another document → OPTION_NOT_AVAILABLE, copy-not-offered': {
			sourceXml: functionXml,
			targetXml: holdingNothingXml,
		},
	}

	async function act({ source, target }: SclTest.ActParams<RefusedCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const refused = target.query.lifecycle.report(ssdCopyOf({ sourceQuery: source.query })).then(
			() => 'reported',
			(error: unknown) => {
				const refusal = toDialecteError(error)
				return { key: refusal?.key, meta: refusal?.meta }
			},
		)
		await expect(refused).resolves.toEqual({
			key: 'OPTION_NOT_AVAILABLE',
			meta: { option: 'scenario', value: 'copy', reason: 'copy-not-offered' },
		})
	}

	runSclTestCases.withoutExport({ testCases, act })
})

/** A copy of B1 with the ssd verb, read from another document, typed loosely: a caller may ask for any verb. */
function ssdCopyOf(params: { sourceQuery: Scl.Query }): LifecycleReportParams {
	return {
		verb: 'ssd',
		sourceQuery: params.sourceQuery,
		ref: B1,
		anchor: VL9,
		scenario: COPY,
	} as unknown as LifecycleReportParams
}

// A copy into another document is a plain copy: every element a uuid of its own, its lineage (templateUuid, originUuid) as
// copied, no provenance written for it.
describe('copy from another document - the lineage as copied, a uuid of its own', () => {
	type LineageCase = SclTest.BaseXmlTestCase & { targetXml: string; copy: CopyCase }

	const testCases: SclTest.TestCases<LineageCase> = {
		'F5 from another document to B9 → F5 and XCBR5 keep their templateUuid, FB5 its originUuid, every uuid fresh, no file reference':
			{
				sourceXml: lineageXml,
				targetXml: holdingNothingXml,
				copy: { verb: 'fsd', ref: ref('Function', 'f5'), anchor: B9 },
				expectedQueries: [
					`${COPIES_IN_B9}/default:Function[@name="F5"][@templateUuid="tf5"][@uuid][not(@uuid="f5")]/default:LNode[@templateUuid="tl5"][@uuid][not(@uuid="l5")]`,
					`${COPIES_IN_B9}/default:Function[@name="F5"]/default:Private/v2019C1:BehaviorDescription[@name="FB5"][@originUuid="ob5"]`,
				],
				unexpectedQueries: [
					`${COPIES_IN_B9}//v2019C1:FunctionSclRef`,
					`${COPIES_IN_B9}//*[@uuid="f5" or @uuid="l5"]`,
				],
			},
		'A5 from another document to B9 → A5 keeps its templateUuid and originUuid, F5 its templateUuid, every uuid fresh, no file reference':
			{
				sourceXml: lineageXml,
				targetXml: holdingNothingXml,
				copy: { verb: 'asd', ref: ref('Application', 'a5'), anchor: B9 },
				expectedQueries: [
					`${COPIES_IN_B9}//v2019C1:Application[@name="A5"][@templateUuid="ta5"][@originUuid="oa5"][@uuid][not(@uuid="a5")]`,
					`${COPIES_IN_B9}/default:Function[@name="F5"][@templateUuid="tf5"][not(@uuid="f5")]/default:LNode[@templateUuid="tl5"][not(@uuid="l5")]`,
				],
				unexpectedQueries: [
					`${COPIES_IN_B9}//v2019C1:ApplicationSclRef`,
					`${COPIES_IN_B9}//v2019C1:FunctionSclRef`,
				],
			},
	}

	async function act({
		testCase,
		source,
		target,
	}: SclTest.ActParams<LineageCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		await expect(
			applyCopyFrom({ target, sourceQuery: source.query, copy: testCase.copy }),
		).resolves.toBe('committed')
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})
