import { reportOrFail } from '../ied-template-base-test-steps'
import { iidUpdateOfP1 } from './iid-connection-update-test-steps'

import { expect } from 'vitest'

import type { SclTest } from '@/v2019C1/test'

/**
 * `tx.lifecycle.update.ied` of P1 from the case's IID as a fork, asked directly: given the report of that update when
 * `withReport`, else none, and never decisions. Fails the case when refused.
 */
export async function updateP1Directly(params: {
	project: SclTest.ActParams<SclTest.BaseXmlTestCase>['project']
	target: NonNullable<SclTest.ActParams<SclTest.BaseXmlTestCase>['target']>
	sourceXml: string
	withReport: boolean
}): Promise<void> {
	const { project, target, sourceXml, withReport } = params
	const update = await iidUpdateOfP1({ project, target, sourceXml })
	const report = withReport ? await reportOrFail(target.query.lifecycle.report(update)) : undefined
	await target
		.transaction(async function updateP1(tx) {
			await tx.lifecycle.update.ied({
				sourceQuery: update.sourceQuery,
				iedRef: update.ref,
				anchor: update.anchor,
				fileType: 'IID',
				scenario: 'fork',
				targetInstance: update.targetInstance,
				...(report ? { report } : {}),
			})
		})
		.catch(function refused(error: unknown): never {
			return expect.fail(`the update was refused: ${String(error)}`)
		})
}
