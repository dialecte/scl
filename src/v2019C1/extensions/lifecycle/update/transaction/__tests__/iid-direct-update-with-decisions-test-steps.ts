import { reportOrFail } from '../ied-template-base-test-steps'
import { iidUpdateOfP1 } from './iid-connection-update-test-steps'

import { expect } from 'vitest'

import { allGroups } from '@/v2019C1/extensions/lifecycle/engine/diff'

import type { DecisionMap } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'

/**
 * `tx.lifecycle.update.ied` of P1 from the case's IID as a fork, asked directly with a decision skipping the group that
 * changes an address value to `skippedValue` (its id read from the report of that update) and no report given.
 * Fails the case when refused.
 */
export async function updateP1DirectlySkippingAValue(params: {
	project: SclTest.ActParams<SclTest.BaseXmlTestCase>['project']
	target: NonNullable<SclTest.ActParams<SclTest.BaseXmlTestCase>['target']>
	sourceXml: string
	skippedValue: string
}): Promise<void> {
	const { project, target, sourceXml, skippedValue } = params
	const update = await iidUpdateOfP1({ project, target, sourceXml })
	const report = await reportOrFail(target.query.lifecycle.report(update))
	const skipped = allGroups(report).find(
		(group) => group.primary.tagName === 'P' && group.primary.textChange?.after === skippedValue,
	)
	if (!skipped) return expect.fail(`no group changes an address value to ${skippedValue}`)
	const decisions: DecisionMap = new Map([[skipped.id, 'skip']])
	await target
		.transaction(async function updateP1(tx) {
			await tx.lifecycle.update.ied({
				sourceQuery: update.sourceQuery,
				iedRef: update.ref,
				anchor: update.anchor,
				fileType: 'IID',
				scenario: 'fork',
				targetInstance: update.targetInstance,
				decisions,
			})
		})
		.catch(function refused(error: unknown): never {
			return expect.fail(`the update was refused: ${String(error)}`)
		})
}
