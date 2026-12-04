import { EXT_REF_CONTROL_BLOCK_PAIR } from '../constants/control-blocks.constants'
import { POLL_SERVICE, SERVICE_BY_CONTROL_BLOCK } from '../constants/subscribe.constants'
import { dataSetNamed, readsFcda } from './plan-unused-data-cleanup'

import {
	DATA_OBJECT_ATTRIBUTE,
	EXPECTED_SERVICE_ATTRIBUTE,
	SERVICE_TYPE_ATTRIBUTE,
} from '@/v2019C1/constants/attribute-names.constants'
import { iedNameOf } from '@/v2019C1/extensions/reference/query/ied-tuple/ied-name-of'
import { ownIedName } from '@/v2019C1/extensions/reference/query/ied-tuple/own-ied-name'
import { readAttribute } from '@/v2019C1/helpers'

import type { SubscribeRefusalReason } from '../transaction/subscribe.types'
import type { ControlBlockNode, IedNode } from './ied-section.types'
import type { UnusedDataSection } from './unused-data-section.types'

/** The data-set entries a control block sends: those of the data set its `datSet` names, in its own logical node. */
// dialecte-allow duplicate-read, shared-export-changed: the entries of the data set a control block sends, from the cleanup read; the others edit entries
export function dataSetEntriesOf(params: {
	controlBlock: ControlBlockNode
	unusedData: UnusedDataSection
}): IedNode<'FCDA'>[] {
	const { controlBlock, unusedData } = params
	const dataSet = unusedData.dataSets.find((candidate) =>
		dataSetNamed({ controlBlock, dataSet: candidate }),
	)
	if (!dataSet) return []
	return unusedData.fcdas.filter((fcda) => fcda.record.parent?.id === dataSet.record.id)
}

/**
 * Why an ExtRef cannot be bound to a control block, from what it and the control block hold: served by polling, which
 * has no control block; expecting or already holding another service than the control block's; naming no data object
 * (a template); naming another IED than the control block's; naming data its data set does not hold. `undefined` when
 * it can be bound. Rights and an existing binding are judged by the caller.
 */
// dialecte-allow shared-export-changed: used by the verb in the transaction folder, as the other dataflow queries are
export function subscribeRefusalOf(params: {
	extRef: IedNode<'ExtRef'>
	controlBlock: ControlBlockNode
	entries: readonly IedNode<'FCDA'>[]
}): SubscribeRefusalReason | undefined {
	const { extRef, controlBlock, entries } = params
	const { record, ancestry } = extRef
	const service = SERVICE_BY_CONTROL_BLOCK.get(controlBlock.record.tagName)
	const written = readAttribute({ record, name: SERVICE_TYPE_ATTRIBUTE, defaults: 'none' })
	const expected = readAttribute({ record, name: EXPECTED_SERVICE_ATTRIBUTE, defaults: 'none' })
	if (written === POLL_SERVICE || expected === POLL_SERVICE) return 'poll'
	if ((written && written !== service) || (expected && expected !== service))
		return 'service-mismatch'
	if (!readAttribute({ record, name: DATA_OBJECT_ATTRIBUTE, defaults: 'none' })) return 'no-data'
	const named = iedNameOf({ role: EXT_REF_CONTROL_BLOCK_PAIR.tuple.ied, record, ancestry })
	if (named !== undefined && named !== ownIedName({ ancestry: controlBlock.ancestry }))
		return 'not-the-publisher'
	if (!entries.some((fcda) => readsFcda({ reader: extRef, fcda }))) return 'data-not-in-data-set'
	return undefined
}
