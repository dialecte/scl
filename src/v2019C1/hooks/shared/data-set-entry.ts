import { DATA_SET_SENDER_TAGS } from './data-set-entry.constants'

import { CONF_REV_CONTROL_TAGS } from '@/v2019C1/extensions/lifecycle/layers/ied/bump-data-set-conf-revs.constants'
import { nextConfRev, statedConfRev } from '@/v2019C1/extensions/lifecycle/layers/ied/conf-rev'
import { CONF_REV_STEP } from '@/v2019C1/extensions/lifecycle/layers/ied/conf-rev.constants'
import { readAttribute } from '@/v2019C1/helpers'

import type { ConfRevChanges, DataSetRemoval } from './data-set-entry.types'
import type { AnyRawRecord } from '@dialecte/core'

/**
 * The configuration revisions a change of a data set's entries raises: each control block given that sends it (one of
 * `CONF_REV_CONTROL_TAGS`, its `datSet` the data set's name) takes the common data-set revision step. A counter that is
 * no unsigned 32-bit number, or would pass its limit, is left as it is (`refusals`, with the value it holds and why);
 * a control block stating none (`confRev` is optional on a GOOSE or sampled value control) has nothing to raise.
 * Pure: the caller reads the data set's logical node's control blocks.
 */
export function confRevChangesOf(params: {
	dataSetName: string
	blocks: readonly AnyRawRecord[]
}): ConfRevChanges {
	const { dataSetName, blocks } = params
	const changes: ConfRevChanges = { raises: [], refusals: [] }
	for (const block of blocks) {
		if (!CONF_REV_CONTROL_TAGS.has(block.tagName)) continue
		if (readAttribute({ record: block, name: 'datSet', defaults: 'none' }) !== dataSetName) continue
		const stated = statedConfRev(block)
		const next = nextConfRev({ stated, step: CONF_REV_STEP })
		if ('absent' in next) continue
		if ('next' in next) changes.raises.push({ block, confRev: next.next })
		else
			changes.refusals.push({
				block,
				value: 'value' in stated ? stated.value : '',
				refusal: next.refusal,
			})
	}
	return changes
}

/**
 * What a data set that goes (its last entry gone, or deleted) leaves its control blocks: each given that sends it (one
 * of `DATA_SET_SENDER_TAGS`, a log control included; its `datSet` the data set's name) loses its `datSet`, an optional
 * reference, and one keeping a configuration revision takes the common data-set step as for any change of the data set reference
 * ({@link confRevChangesOf}). Pure: the caller reads the control blocks of
 * the data set's logical node; the one rule the delete cascade and a reconcile share.
 */
export function dataSetRemovalsOf(params: {
	dataSetName: string
	blocks: readonly AnyRawRecord[]
}): DataSetRemoval[] {
	const { dataSetName, blocks } = params
	const { raises, refusals } = confRevChangesOf({ dataSetName, blocks })
	const raised = new Map(raises.map((raise) => [raise.block.id, raise.confRev]))
	const refused = new Map(refusals.map((entry) => [entry.block.id, entry]))
	return blocks.flatMap((block): DataSetRemoval[] => {
		if (!DATA_SET_SENDER_TAGS.has(block.tagName)) return []
		if (readAttribute({ record: block, name: 'datSet', defaults: 'none' }) !== dataSetName)
			return []
		const entry = refused.get(block.id)
		return [
			{
				block,
				confRev: raised.get(block.id),
				...(entry ? { refused: { value: entry.value, refusal: entry.refusal } } : {}),
			},
		]
	})
}
