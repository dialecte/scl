import { toDialecteError } from '@dialecte/core'
import { expect } from 'vitest'

import type {
	CommitRefusalSeen,
	RefusedTestCase,
	Write,
	WriteTestCase,
} from './received-dataflow-ieds-test-steps.types'
import type { SclTest } from '@/v2019C1/test'

/** The refusal of a transaction's commit, with the IED and the record it names; none when it commits. */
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
			| { reason?: unknown; ied?: { name?: string }; record?: CommitRefusalSeen['record'] }
			| undefined
		return {
			key: dialecteError.key,
			reason: meta?.reason,
			ied: meta?.ied?.name,
			record: meta?.record,
		}
	}
}

/** Commits the case's write and expects the refusal of a received dataflow IED with the case's reason and record. */
export async function expectDataflowRefusal({
	source,
	testCase,
}: SclTest.ActParams<RefusedTestCase>): Promise<SclTest.ActResult> {
	const { write, reason, record } = testCase
	return await expectRefusedAs({
		source,
		write,
		seen: { key: 'IED_DATAFLOW_WRITTEN', reason, record },
	})
}

/** Commits a write and expects its refusal to say what `seen` gives (the record named matched on the fields given). */
export async function expectRefusedAs(params: {
	source: SclTest.ActParams<SclTest.BaseXmlTestCase>['source']
	write: Write
	seen: Partial<CommitRefusalSeen>
}): Promise<SclTest.ActResult> {
	const refused = await refusalOf({ source: params.source, write: params.write })
	expect(refused).toMatchObject(params.seen)
	return { assertOn: 'source' }
}

/** Commits the case's write and expects it written. */
export async function expectCommitted({
	source,
	testCase,
}: SclTest.ActParams<WriteTestCase>): Promise<SclTest.ActResult> {
	const refused = await refusalOf({ source, write: testCase.write })
	expect(refused).toBeUndefined()
	return { assertOn: 'source' }
}
