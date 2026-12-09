import { expect } from 'vitest'

import type {
	AddressTagName,
	ControlBlockAddressTestCase,
} from './control-block-address-test-steps.types'
import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

/** A GSE or SMV naming its control block by `ldInst` and `cbName` alone (no `cbUuid`), added under a ConnectedAP. */
export async function addNamesOnlyAddress(params: {
	tx: Scl.Transaction
	connectedAp: string
	tagName: AddressTagName
	ldInst: string
	cbName: string
}): Promise<void> {
	const { tx, connectedAp, tagName, ldInst, cbName } = params
	await tx.addChild(
		{ tagName: 'ConnectedAP', id: connectedAp },
		{ tagName, attributes: { ldInst, cbName } },
	)
}

/**
 * Commits every step but the last, then runs the last one inside a transaction that reads what it staged and what
 * the commit preview lists as not followed before committing it.
 */
export async function actSteps({
	source,
	testCase,
}: SclTest.ActParams<ControlBlockAddressTestCase>): Promise<SclTest.ActResult> {
	const committedSteps = testCase.steps.slice(0, -1)
	const lastStep = testCase.steps.at(-1)
	if (!lastStep) throw new Error('a case needs at least one step')
	for (const step of committedSteps) {
		await source.transaction(step)
	}
	let staged: readonly Scl.Operation[] = []
	let notFollowed: string[] = []
	await source.transaction(async function renameAndInspect(tx) {
		await lastStep(tx)
		staged = tx.getStagedOperations()
		const preview = await tx.cleanUp.commitPrune()
		notFollowed = (preview.notFollowed ?? []).map(
			(reference) =>
				`${reference.element.tagName} ${reference.attribute} ${reference.value} ${reference.reason}`,
		)
	})
	for (const recordId of testCase.writtenOnce ?? []) {
		expect(staged.filter((operation) => operation.newRecord?.id === recordId)).toHaveLength(1)
	}
	for (const [tagName, count] of Object.entries(testCase.stagedUpdates ?? {})) {
		const updatedIds = staged
			.filter(
				(operation) => operation.status === 'updated' && operation.newRecord?.tagName === tagName,
			)
			.map((operation) => operation.newRecord?.id)
		// a record the hook and then the commit's binding both write is one update of that record
		expect(new Set(updatedIds).size).toBe(count)
	}
	expect(notFollowed).toEqual(testCase.notFollowed ?? [])
	return { assertOn: 'source' }
}
