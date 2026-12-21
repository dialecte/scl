import { orThrowRefusal, refuse, throwRefusal } from './refusal'

import { toDialecteError } from '@dialecte/core'
import { describe, expect, it } from 'vitest'

import type { LifecycleRefusal, LifecycleRefusalReason } from './refusal.types'

type ReasonCase = Pick<LifecycleRefusal, 'code' | 'meta'>

/** What a thrown refusal tells: the error's key and meta. */
function thrownBy(call: () => unknown): { key: string | undefined; meta: unknown } {
	try {
		call()
	} catch (error) {
		const refusal = toDialecteError(error)
		return { key: refusal?.key, meta: refusal?.meta }
	}
	throw new Error('the refusal was not thrown')
}

/** A refusal of the case's reason, as the lifecycle sites build them. */
function refusalOf(params: {
	reason: LifecycleRefusalReason
	testCase: ReasonCase
}): LifecycleRefusal {
	const { reason, testCase } = params
	return { ...testCase, reason, detail: `refused (${reason})` }
}

// One case per word of `LifecycleRefusalReason`: the meta its site builds, without the reason.
const reasonCases: Record<LifecycleRefusalReason, ReasonCase> = {
	'other-file': { code: 'NOT_A_VERSION_OF_FILE', meta: { fileUuid: 'a', otherFileUuid: 'b' } },
	'other-ied': { code: 'NOT_A_VERSION_OF_FILE', meta: { iedUuid: 'a', otherIedUuid: 'b' } },
	'other-device': {
		code: 'NOT_A_VERSION_OF_FILE',
		meta: { manufacturer: 'A', otherManufacturer: 'B' },
	},
	'other-name': { code: 'NOT_A_VERSION_OF_FILE', meta: { iedName: 'P1', otherIedName: 'P2' } },
	'target-holds-one-ied': {
		code: 'OPTION_NOT_AVAILABLE',
		meta: { option: 'scenario', value: 'instantiate' },
	},
	'source-extension': {
		code: 'OPTION_NOT_AVAILABLE',
		meta: { option: 'sourceExtension', value: '.icd' },
	},
	'source-not-read': { code: 'OPTION_NOT_AVAILABLE', meta: { option: 'source', value: 'scd' } },
	'instance-file-not-fork': {
		code: 'OPTION_NOT_AVAILABLE',
		meta: { option: 'source', value: 'iid' },
	},
	'already-in-project': {
		code: 'OPTION_NOT_AVAILABLE',
		meta: { option: 'scenario', value: 'fork' },
	},
	'source-not-updated': { code: 'OPTION_NOT_AVAILABLE', meta: { option: 'source', value: 'ssd' } },
	'no-instance': { code: 'TARGET_INSTANCE_REQUIRED', meta: { instances: [] } },
	'no-lineage': { code: 'TARGET_INSTANCE_REQUIRED', meta: { instances: [] } },
	'not-an-instance': { code: 'TARGET_INSTANCE_REQUIRED', meta: { instances: [] } },
	'several-instances': { code: 'TARGET_INSTANCE_REQUIRED', meta: { instances: [] } },
	'ied-frozen': { code: 'OPTION_NOT_AVAILABLE', meta: { option: 'engRight', value: 'fix' } },
	'copy-root-only': { code: 'OPTION_NOT_AVAILABLE', meta: { option: 'ref', value: 'SubFunction' } },
	'copy-not-offered': { code: 'OPTION_NOT_AVAILABLE', meta: { option: 'scenario', value: 'copy' } },
	'ied-shared': { code: 'OPTION_NOT_AVAILABLE', meta: { option: 'copiedIeds', value: 'sh' } },
	'ied-not-bound': { code: 'OPTION_NOT_AVAILABLE', meta: { option: 'copiedIeds', value: 'pz' } },
}

describe('throwRefusal - the reason of a refusal in the meta of the error it throws', () => {
	for (const [reason, testCase] of Object.entries(reasonCases) as [
		LifecycleRefusalReason,
		ReasonCase,
	][]) {
		it(`${reason} refused → the thrown error's meta.reason is that word, the other keys as the site gave them`, () => {
			const thrown = thrownBy(() => throwRefusal(refusalOf({ reason, testCase })))
			expect(thrown).toEqual({ key: testCase.code, meta: { ...testCase.meta, reason } })
		})
	}

	it('a meta that already held the reason → the same value, the other keys unchanged', () => {
		const meta = { reason: 'other-ied', iedUuid: 'a', otherIedUuid: 'b' }
		const refusal: LifecycleRefusal = {
			code: 'NOT_A_VERSION_OF_FILE',
			reason: 'other-ied',
			meta,
			detail: 'refused',
		}
		expect(thrownBy(() => throwRefusal(refusal))).toEqual({
			key: 'NOT_A_VERSION_OF_FILE',
			meta: { reason: 'other-ied', iedUuid: 'a', otherIedUuid: 'b' },
		})
	})

	it('a refused answer of a check, thrown by orThrowRefusal → the meta of the answer plus the reason', () => {
		const answer = refuse(
			refusalOf({ reason: 'no-instance', testCase: reasonCases['no-instance'] }),
		)
		expect(thrownBy(() => orThrowRefusal(answer))).toEqual({
			key: 'TARGET_INSTANCE_REQUIRED',
			meta: { ...answer.refused.meta, reason: 'no-instance' },
		})
	})
})

describe('refuse - the answer of a check that refuses', () => {
	it('a refusal answered → its meta has no reason key, the reason is beside the meta', () => {
		const answer = refuse(
			refusalOf({ reason: 'already-in-project', testCase: reasonCases['already-in-project'] }),
		)
		expect(answer.refused.meta).toEqual({ option: 'scenario', value: 'fork' })
		expect(answer.refused.reason).toBe('already-in-project')
	})

	it('no instance named among several → the meta still lists the instances and names the one asked', () => {
		const meta = {
			instances: [
				{ tagName: 'IED', id: 'p1' },
				{ tagName: 'IED', id: 'p2' },
			],
			named: { tagName: 'IED', id: 'p9' },
		}
		const answer = refuse({
			code: 'TARGET_INSTANCE_REQUIRED',
			reason: 'not-an-instance',
			meta,
			detail: 'refused',
		})
		expect(answer.refused.meta).toEqual(meta)
	})
})
