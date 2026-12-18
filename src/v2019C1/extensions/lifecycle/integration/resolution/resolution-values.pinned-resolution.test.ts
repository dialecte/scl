import {
	invalidResolution,
	placedThenUpdated,
	refusalFrom,
} from './__tests__/resolution-values-steps'

import { describe, expect, it } from 'vitest'

import type { Resolution } from '@/v2019C1/extensions/lifecycle/contract.types'

describe('report: a resolution that was valid at base stays as it is', () => {
	const absent: [string, Resolution | null | undefined][] = [
		['null', null],
		['absent', undefined],
		['a field set to undefined', { takeOver: undefined, decisions: undefined }],
	]

	it.each(absent)('a resolution given as %s is reported, as before', async (_name, resolution) => {
		const { document, update } = await placedThenUpdated()

		const refusal = await refusalFrom(
			document.query.lifecycle.report({ ...update, resolution: invalidResolution(resolution) }),
		)

		expect(refusal.key).toBeUndefined()
	})

	it('every option word the field table lists is reported, as before', async () => {
		const { document, update } = await placedThenUpdated()
		const resolution: Resolution = {
			keepNameTypesFrom: 'source',
			boundLogicalNodeTypes: 'keep',
			referencesByName: 'never',
			sharedFunctions: 'merge',
			consumerManagedTags: ['Bay'],
			takeOver: 'all',
			notPermitted: 'apply',
			keep: 'all',
			supervision: 'keep-project',
			inputProposals: 'none',
		}

		const refusal = await refusalFrom(document.query.lifecycle.report({ ...update, resolution }))

		expect(refusal.key).toBeUndefined()
	})

	it('a mapping for a source element the report does not hold is refused MAPPING_CHOICE_UNKNOWN', async () => {
		const { document, update } = await placedThenUpdated()
		const mappings = new Map([['no-such-source', { create: { name: 'X' } }]])

		const refusal = await refusalFrom(
			document.query.lifecycle.report({ ...update, resolution: { mappings } }),
		)

		expect(refusal.key).toBe('MAPPING_CHOICE_UNKNOWN')
	})
})
