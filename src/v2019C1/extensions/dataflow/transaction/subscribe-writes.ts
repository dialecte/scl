import { EXT_REF_CONTROL_BLOCK_PAIR } from '../constants/control-blocks.constants'
import {
	CLIENTS_CONTAINER_TAG,
	EXT_REF_IED_ATTRIBUTE,
	FCDA_ADDRESS_ATTRIBUTES,
	LOGICAL_NODE_UUID_ATTRIBUTE,
	REGISTRATION_AP_REF_ATTRIBUTE,
	SERVICE_BY_CONTROL_BLOCK,
	WIDENED_ATTRIBUTES,
} from '../constants/subscribe.constants'
import { chooseApRef } from '../query/choose-ap-ref'
import { readsFcda } from '../query/plan-unused-data-cleanup'
import { readConnectedAps } from '../query/read-connected-aps'
import { tupleNamesOf } from '../query/tuple-names-of'

import { TUPLE_REFERENCE_PAIRS } from '@/v2019C1/constants/reference-pairs'
import { ownIedName } from '@/v2019C1/extensions/reference/query/ied-tuple/own-ied-name'
import { targetTupleParts } from '@/v2019C1/extensions/reference/query/ied-tuple/target-tuple-address'
import { readAttribute } from '@/v2019C1/helpers'

import type { ControlBlockNode, IedNode, IedSection } from '../query/ied-section.types'
import type { RegistrationPlan } from '../query/plan-subscriber-registration.types'
import type { SubscribeRegistration, SubscribeResult } from './subscribe.types'
import type { Config, Scl } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'

/**
 * Binds each ExtRef to the control block: its service, the names and uuid of the control block, and the uuid of the
 * publisher logical node when it holds none. An ExtRef naming no IED gets the publisher's, with the address of the
 * data-set entry it reads where it holds none.
 */
export async function writeBinding(params: {
	tx: Core.Transaction<Config>
	binding: readonly IedNode<'ExtRef'>[]
	controlBlock: ControlBlockNode
	entries: readonly IedNode<'FCDA'>[]
	publisherUuid: string | undefined
}): Promise<void> {
	const { tx, binding, controlBlock, entries, publisherUuid } = params
	const attributes = bindingAttributes({ controlBlock })
	for (const node of binding) {
		const holdsUuid = readAttribute({
			record: node.record,
			name: LOGICAL_NODE_UUID_ATTRIBUTE,
			defaults: 'none',
		})
		const written =
			publisherUuid && !holdsUuid ? { [LOGICAL_NODE_UUID_ATTRIBUTE]: publisherUuid } : {}
		// the untyped surface takes string values only
		await tx.any.update(node.ref, {
			attributes: {
				...attributes,
				...publisherNames({ node, controlBlock, entries }),
				...written,
			} as Record<string, string>,
		})
	}
}

/**
 * What an ExtRef naming no IED is given to name its publisher: the IED of the control block, and the logical node
 * address of the entry it reads, for each part it leaves out (the data it names stays as it is). Nothing for one naming an IED already.
 */
function publisherNames(params: {
	node: IedNode<'ExtRef'>
	controlBlock: ControlBlockNode
	entries: readonly IedNode<'FCDA'>[]
}): Record<string, string> {
	const { node, controlBlock, entries } = params
	const publisher = ownIedName({ ancestry: controlBlock.ancestry })
	if (!EXT_REF_IED_ATTRIBUTE || !publisher) return {}
	if (readAttribute({ record: node.record, name: EXT_REF_IED_ATTRIBUTE, defaults: 'none' }))
		return {}
	const entry = entries.find((fcda) => readsFcda({ reader: node, fcda }))
	const fromEntry = FCDA_ADDRESS_ATTRIBUTES.flatMap((name) => {
		const named = entry && readAttribute({ record: entry.record, name, defaults: 'none' })
		const held = readAttribute({ record: node.record, name, defaults: 'none' })
		return named && !held ? [[name, named]] : []
	})
	return { [EXT_REF_IED_ATTRIBUTE]: publisher, ...Object.fromEntries(fromEntry) }
}

/** The attributes binding an ExtRef to a control block writes: its service, and the names and uuid of the control block. */
function bindingAttributes(params: {
	controlBlock: ControlBlockNode
}): Record<string, string | undefined> {
	const { controlBlock } = params
	const { record, ancestry } = controlBlock
	const parts = targetTupleParts({ record, ancestry })
	const names = tupleNamesOf({
		pair: EXT_REF_CONTROL_BLOCK_PAIR,
		parts: parts ?? { kind: 'cb', ied: '' },
	})
	// the IED the ExtRef names is the publisher's already (it is refused otherwise), written as it is
	const ofControlBlock = Object.fromEntries(
		Object.entries(names).filter(([name]) => name !== EXT_REF_IED_ATTRIBUTE),
	)
	return {
		...ofControlBlock,
		[EXT_REF_CONTROL_BLOCK_PAIR.targetByAttribute.attribute]: SERVICE_BY_CONTROL_BLOCK.get(
			record.tagName,
		),
		[EXT_REF_CONTROL_BLOCK_PAIR.attribute.uuid]:
			readAttribute({ record, name: 'uuid', defaults: 'none' }) || undefined,
	}
}

/** The access point the new registration names, or what a person decides when the rule does not settle it. */
export async function settleApRef(params: {
	tx: Core.Transaction<Config>
	iedSection: IedSection
	plan: RegistrationPlan
	controlBlock: ControlBlockNode
	extRef: IedNode<'ExtRef'>
}): Promise<{ apRef?: string; mustDecide?: SubscribeResult['mustDecide'][number] }> {
	const { tx, iedSection, plan, controlBlock, extRef } = params
	if (plan.kind !== 'add-iedname' && plan.kind !== 'add-client') return {}
	if (plan.apRef) return { apRef: plan.apRef }
	const connections = await readConnectedAps(tx)
	const choice = chooseApRef({
		controlBlock,
		publisher: ownIedName({ ancestry: controlBlock.ancestry }) ?? '',
		subscriber: ownIedName({ ancestry: extRef.ancestry }) ?? '',
		subscriberAccessPoints: iedSection.accessPointNamesByIed.get(extRef.ied.id) ?? new Set(),
		connections,
	})
	if (!('candidates' in choice)) return { apRef: choice.apRef }
	return { mustDecide: { what: 'ap-ref', subscriber: extRef.ied, candidates: choice.candidates } }
}

/** Writes what the plan says: the registrations created or widened, listed. */
export async function writeRegistration(params: {
	tx: Core.Transaction<Config>
	plan: RegistrationPlan
	controlBlock: ControlBlockNode
	subscriber: IedNode<'ExtRef'>
	apRef: string | undefined
}): Promise<SubscribeRegistration[]> {
	const { tx, plan, controlBlock, subscriber, apRef } = params
	if (plan.kind === 'widen') {
		// `update` removes an attribute given `undefined`; the untyped surface takes string values only
		const cleared: Record<string, string | undefined> = Object.fromEntries(
			WIDENED_ATTRIBUTES.map((name) => [name, undefined]),
		)
		await tx.any.update(plan.registration.ref, { attributes: cleared as Record<string, string> })
		return [{ element: plan.registration.ref, effect: 'widened' }]
	}
	if (plan.kind === 'add-iedname') {
		const created = await tx.any.addChild(controlBlock.ref, {
			tagName: 'IEDName',
			attributes: definedOnly({ [REGISTRATION_AP_REF_ATTRIBUTE]: apRef }),
			value: ownIedName({ ancestry: subscriber.ancestry }),
		})
		return [{ element: { tagName: 'IEDName', id: created.id }, effect: 'created' }]
	}
	if (plan.kind === 'add-client') {
		const container = plan.container ?? (await addClientsContainer({ tx, controlBlock }))
		const names = tupleNamesOf({ pair: TUPLE_REFERENCE_PAIRS.ClientLN[0], parts: plan.parts })
		const created = await tx.any.addChild(container, {
			tagName: 'ClientLN',
			attributes: definedOnly({
				...names,
				[REGISTRATION_AP_REF_ATTRIBUTE]: apRef,
				[TUPLE_REFERENCE_PAIRS.ClientLN[0].attribute.uuid]: plan.lnUuid,
			}),
		})
		return [{ element: { tagName: 'ClientLN', id: created.id }, effect: 'created' }]
	}
	return []
}

// dialecte-allow duplicate-read: the other helper filters another record shape
/** The attributes given that hold a value. */
function definedOnly(attributes: Record<string, string | undefined>): Record<string, string> {
	return Object.fromEntries(
		Object.entries(attributes).flatMap(([name, value]) =>
			value === undefined ? [] : [[name, value]],
		),
	)
}

/** A new `RptEnabled` serving one client, in a report control block that has none. */
async function addClientsContainer(params: {
	tx: Core.Transaction<Config>
	controlBlock: ControlBlockNode
}): Promise<Scl.Ref<'RptEnabled'>> {
	const { tx, controlBlock } = params
	const created = await tx.any.addChild(controlBlock.ref, {
		tagName: CLIENTS_CONTAINER_TAG,
		attributes: { max: '1' },
	})
	return { tagName: CLIENTS_CONTAINER_TAG, id: created.id }
}
