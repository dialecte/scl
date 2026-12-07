import { SETTABLE_VALUE_KIND } from '../../lifecycle/engine/value-ownership.constants'
import {
	SUPERVISION_BY_CONTROL_BLOCK,
	SUPERVISION_REFERENCE_ATTRIBUTE,
} from '../constants/supervision.constants'
import { attributeOf, writtenReferenceOf } from './supervisions'

import { readValueTypes } from '@/v2019C1/extensions/data-model/query/read-value-types'
import { readValueImport } from '@/v2019C1/helpers'

import type { SubscribeSupervisionLeft } from '../transaction/subscribe.types'
import type {
	PlanSubscriberSupervisionParams,
	SupervisionPlan,
} from './plan-subscriber-supervision.types'
import type { FreeSupervision, SupervisionKind } from './supervisions.types'
import type { Scl } from '@/v2019C1/config'
import type { ValueTypes } from '@/v2019C1/extensions/data-model/query/read-value-types.types'

// dialecte-allow shared-export-changed: used by the verb in the transaction folder, as the other dataflow queries are
/**
 * What a subscribe does of the supervision of its control block in the subscriber IED: nothing for a report control
 * block or one the subscriber supervises already; else the reference to the publisher's control block goes into the
 * `setSrcRef` of the one supervising logical node (LGOS for GOOSE, LSVS for sampled values) of the subscriber IED whose
 * `setSrcRef` holds no value and which the system tool may write. Not assigned, and left to `implement`: with none
 * (`none-free`), with several (`several-free`), or when the only ones free are read-only (`not-settable`). Reads the
 * data types only when a free logical node exists.
 *
 * @internal
 */
export async function planSubscriberSupervision(
	params: PlanSubscriberSupervisionParams,
): Promise<SupervisionPlan> {
	const { context, controlBlock, subscriber } = params
	const kind =
		SUPERVISION_BY_CONTROL_BLOCK[
			controlBlock.record.tagName as keyof typeof SUPERVISION_BY_CONTROL_BLOCK
		]
	const reference = writtenReferenceOf({ controlBlock })
	if (!kind || !reference) return { kind: 'none' }
	const index = await context.supervisionIndex()
	if (index.supervisionOf({ controlBlock, subscriber })) return { kind: 'none' }

	const free = index.freeOf({ subscriber, lnClass: kind.lnClass })
	const types = free.length > 0 ? await readValueTypes(context.query) : undefined
	const writable = free.filter((candidate) => types && isWritable({ candidate, kind, types }))
	if (writable.length === 1) return { kind: 'assign', free: writable[0], reference }
	const left = {
		subscriber,
		controlBlock: controlBlock.ref as Scl.Ref<'GSEControl' | 'SampledValueControl'>,
		category: kind.lnClass as 'LGOS' | 'LSVS',
	}
	if (writable.length > 1) return leftWith({ ...left, why: 'several-free', candidates: writable })
	const readOnly = free.filter((candidate) => !writable.includes(candidate))
	return readOnly.length > 0
		? leftWith({ ...left, why: 'not-settable', candidates: readOnly })
		: leftWith({ ...left, why: 'none-free', candidates: [] })
}

function leftWith(
	params: Omit<SubscribeSupervisionLeft, 'candidates'> & { candidates: readonly FreeSupervision[] },
): SupervisionPlan {
	const { candidates, ...rest } = params
	return {
		kind: 'left',
		left: { ...rest, candidates: candidates.map(({ node }) => node.ref as Scl.Ref<'LN'>) },
	}
}

/**
 * Whether the system tool may write the `setSrcRef` of a supervising logical node: its `valKind` is `Set` (the
 * instance's, else its data attribute's in the type, else the schema default) or its `valImport` is true.
 */
function isWritable(params: {
	candidate: FreeSupervision
	kind: SupervisionKind
	types: ValueTypes
}): boolean {
	const { candidate, kind, types } = params
	const { node, dai } = candidate
	const lnType = attributeOf({ record: node.record, name: 'lnType' })
	const objectType = lnType && types.membersById.get(lnType)?.get(kind.dataObject)?.type
	const attribute = objectType
		? types.membersById.get(objectType)?.get(SUPERVISION_REFERENCE_ATTRIBUTE)
		: undefined
	const valKind =
		attributeOf({ record: dai, name: 'valKind' }) ??
		attribute?.definition.valKind ??
		SETTABLE_VALUE_KIND
	return (
		valKind === SETTABLE_VALUE_KIND ||
		readValueImport({ instance: dai, dataAttribute: attribute?.record })
	)
}
