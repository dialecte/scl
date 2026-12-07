import { toDialecteError } from '@dialecte/core'
import { expect } from 'vitest'

import type {
	CommitRefusalSeen,
	RefusedTestCase,
	Write,
} from './received-dataflow-ieds-test-steps.types'
import type { SclTest } from '@/v2019C1/test'

/** The refusal of a transaction's commit; none when it commits. */
export async function refusalOf(params: {
	source: SclTest.ActParams<SclTest.BaseXmlTestCase>['source']
	write: Write
}): Promise<CommitRefusalSeen | undefined> {
	try {
		await params.source.transaction(params.write)
		return undefined
	} catch (error) {
		const dialecteError = toDialecteError(error)
		if (!dialecteError) throw error
		const meta = dialecteError.meta as
			| { reason?: unknown; record?: CommitRefusalSeen['record'] }
			| undefined
		return { key: dialecteError.key, reason: meta?.reason, record: meta?.record }
	}
}

/** Commits the case's write and expects the refusal of a received dataflow IED with the case's reason and record. */
export async function expectDataflowRefusal({
	source,
	testCase,
}: SclTest.ActParams<RefusedTestCase>): Promise<SclTest.ActResult> {
	const refused = await refusalOf({ source, write: testCase.write })
	expect(refused?.key).toBe('IED_DATAFLOW_WRITTEN')
	expect(refused?.reason).toBe(testCase.reason)
	expect(refused?.record).toMatchObject(testCase.record)
	return { assertOn: 'source' }
}
