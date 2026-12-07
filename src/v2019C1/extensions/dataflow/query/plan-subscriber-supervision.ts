import { SETTABLE_VALUE_KIND } from '../../lifecycle/engine/value-ownership.constants'
import {
	SUPERVISION_BY_CONTROL_BLOCK,
	SUPERVISION_REFERENCE_ATTRIBUTE,
} from '../constants/supervision.constants'
import { readTypeAttributeValues } from './read-type-attribute-values'
import { attributeOf, writtenReferenceOf } from './supervisions'
import { typeMemberOf } from './type-member-of'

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
 * (`none-free`), with several (`several-free`), or when the only ones free are read-only (`not-settable`). A free logical node may lack the data object or its
 * `setSrcRef`: the type must hold it, and the write creates it. Reads the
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
	if (!kind) return { kind: 'none' }
	const reference = writtenReferenceOf({ controlBlock })
	const left = {
		subscriber,
		controlBlock: controlBlock.ref as Scl.Ref<'GSEControl' | 'SampledValueControl'>,
		category: kind.lnClass as 'LGOS' | 'LSVS',
	}
	const index = await context.supervisionIndex()
	if (index.supervisionOf({ controlBlock, subscriber })) return { kind: 'none' }

	const unassigned = index.freeOf({ subscriber, lnClass: kind.lnClass })
	// the template's types, read once for both the type values and the settability
	const types = unassigned.length > 0 ? await readValueTypes(context.query) : undefined
	const free = types ? await withoutTypeValue({ context, kind, candidates: unassigned, types }) : []
	const states = free.map((candidate) => ({
		candidate,
		state: types ? settabilityOf({ candidate, kind, types }) : ('absent' as const),
	}))
	const writable = states.flatMap(({ candidate, state }) =>
		state === 'writable' ? [candidate] : [],
	)
	if (writable.length === 1) {
		return { kind: 'assign', free: writable[0], reference, dataObject: kind.dataObject }
	}
	if (writable.length > 1) return leftWith({ ...left, why: 'several-free', candidates: writable })
	const readOnly = states.flatMap(({ candidate, state }) =>
		state === 'read-only' ? [candidate] : [],
	)
	return readOnly.length > 0
		? leftWith({ ...left, why: 'not-settable', candidates: readOnly })
		: leftWith({ ...left, why: 'none-free', candidates: [] })
}

/**
 * The free logical nodes whose type gives the `setSrcRef` no value: a type giving it one gives it to every logical node
 * of the type, so those are not free. The types given are those of the template, read once by the caller.
 */
async function withoutTypeValue(params: {
	context: PlanSubscriberSupervisionParams['context']
	kind: SupervisionKind
	candidates: readonly FreeSupervision[]
	types: ValueTypes
}): Promise<readonly FreeSupervision[]> {
	const { context, kind, candidates, types } = params
	const valuesByNode = await readTypeAttributeValues(context.query, {
		nodes: candidates.map(({ node }) => ({ record: node.record, dataObject: kind.dataObject })),
		attribute: SUPERVISION_REFERENCE_ATTRIBUTE,
		types,
	})
	return candidates.filter(
		({ node }) => !valuesByNode.get(node.record.id)?.some((value) => value.value?.trim()),
	)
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
 * instance's, else its data attribute's in the type, else the schema default) or its `valImport` is true. `absent`:
 * the logical node holds no `setSrcRef` and its type has none to create it from.
 */
function settabilityOf(params: {
	candidate: FreeSupervision
	kind: SupervisionKind
	types: ValueTypes
}): 'writable' | 'read-only' | 'absent' {
	const { candidate, kind, types } = params
	const { dai } = candidate
	const attribute = typeMemberOf({
		types,
		node: candidate.node,
		object: kind.dataObject,
		attribute: SUPERVISION_REFERENCE_ATTRIBUTE,
	})
	// a missing data object or `setSrcRef` is created from the type, which must hold it
	const instance = dai ?? attribute?.record
	if (!instance) return 'absent'
	const valKind =
		(dai && attributeOf({ record: dai, name: 'valKind' })) ??
		attribute?.definition.valKind ??
		SETTABLE_VALUE_KIND
	const writable =
		valKind === SETTABLE_VALUE_KIND ||
		readValueImport({ instance, dataAttribute: attribute?.record })
	return writable ? 'writable' : 'read-only'
}
