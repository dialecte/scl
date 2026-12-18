import iidFullOwnedByP from './fixtures/iid-p1-with-the-full-right-owned-by-the-project-p.xml?raw'
import projectEmpty from './fixtures/project-p-empty.xml?raw'
import { importSource, onlyIed, projectRoot } from './ied-placement-test-steps'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { LifecycleScenario } from '@/v2019C1/extensions/lifecycle/contract.types'
import type { SclTest } from '@/v2019C1/test'

const IID_FILE_NAME = 'P1.iid'

type NotForkCase = SclTest.BaseXmlTestCase & {
	scenario: Exclude<LifecycleScenario, 'fork'>
}

/** The refusal of an IID's IED placed as a new IED: the source option, the IID, the instance-file rule in its detail. */
const REFUSED_AS_NEW_IED = {
	key: 'OPTION_NOT_AVAILABLE',
	meta: { option: 'source', value: 'iid', reason: 'instance-file-not-fork' },
	detail: expect.stringContaining('it is placed as a fork only'),
}

// An IID's IED keeps its identity: placed as a new IED (`instantiate`, `template`), the report and the placement both
// refuse it before anything is written, naming the instance-file rule.
describe('query.lifecycle.report and tx.lifecycle.instantiate.ied - the IED of an IID placed as a new IED', () => {
	const testCases: SclTest.TestCases<NotForkCase> = {
		// iidFullOwnedByP: P1 (uuid a...0010); projectEmpty: P holding no IED
		'placed as instantiate → refused, placed as a fork only, nothing written': {
			sourceXml: iidFullOwnedByP,
			targetXml: projectEmpty,
			scenario: 'instantiate',
			expectedQueries: ['/default:SCL[not(default:IED)]'],
		},
		// iidFullOwnedByP: P1 (uuid a...0010); projectEmpty: P holding no IED
		'placed as template → refused, placed as a fork only, nothing written': {
			sourceXml: iidFullOwnedByP,
			targetXml: projectEmpty,
			scenario: 'template',
			expectedQueries: ['/default:SCL[not(default:IED)]'],
		},
	}

	async function act({
		project,
		target,
		testCase,
	}: SclTest.ActParams<NotForkCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		const sourceQuery = await importSource({
			project,
			xml: testCase.sourceXml,
			fileName: IID_FILE_NAME,
		})
		const iedRef = await onlyIed({ sourceQuery })
		const anchor = await projectRoot(target.query)
		const { scenario } = testCase
		const reported = await target.query.lifecycle
			.report({ verb: 'ied', sourceQuery, ref: iedRef, anchor, scenario })
			.then(
				() => undefined,
				(error: unknown) => toDialecteError(error),
			)
		const placed = await target
			.transaction(async function placeIid(tx) {
				await tx.lifecycle.instantiate.ied({
					sourceQuery,
					iedRef,
					anchor,
					fileType: 'IID',
					scenario,
				})
			})
			.then(
				() => undefined,
				(error: unknown) => toDialecteError(error),
			)
		for (const refusal of [reported, placed]) {
			expect(refusal && { key: refusal.key, meta: refusal.meta, detail: refusal.detail }).toEqual(
				REFUSED_AS_NEW_IED,
			)
		}
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})
