import {
	CLIENTS_CONTAINER_TAG,
	DEFAULT_MAX_CLIENTS,
	REGISTRATION_AP_REF_ATTRIBUTE,
} from '../constants/subscribe.constants'
import { maxClientsOf } from './max-clients-of'
import { REPORT_CONTROL_TAG } from './plan-subscription-bookkeeping.constants'
import { readSubscriber } from './read-subscriber'
import { registrationPrecision } from './registration-precision'

import { invariant } from '@dialecte/core/utils'

import { TUPLE_REFERENCE_PAIRS } from '@/v2019C1/constants/reference-pairs'
import { iedNameOf } from '@/v2019C1/extensions/reference/query/ied-tuple/ied-name-of'
import { targetTupleParts } from '@/v2019C1/extensions/reference/query/ied-tuple/target-tuple-address'
import { readAttribute } from '@/v2019C1/helpers'

import type { ControlBlockNode, IedNode } from './ied-section.types'
import type {
	PlanSubscriberRegistrationParams,
	RegistrationPlan,
} from './plan-subscriber-registration.types'
import type { Subscriber } from './resolve-registration.types'
import type { Scl } from '@/v2019C1/config'

/**
 * What the registrations of a control block need so one subscriber is named, once per subscriber: of a GOOSE / SV control
 * block, an `IEDName` for the IED (one naming it, its logical device or its logical node already is enough; one naming
 * only another logical device or node of the IED is widened to the IED); of a report control block, a `ClientLN` for
 * the logical node of the ExtRef, unless one names it, none past the `max` of `RptEnabled` (1 when absent, the element
 * created when the block has none). Reads only.
 */
// dialecte-allow shared-export-changed: used by the verb in the transaction folder, as the other dataflow queries are
export async function planSubscriberRegistration(
	params: PlanSubscriberRegistrationParams,
): Promise<RegistrationPlan> {
	const { context, controlBlock, extRef } = params
	const iedSection = await context.iedSection()
	const subscriber = readSubscriber({ extRef, iedSection })
	const ofIed = controlBlock.registrations.filter(
		(registration) => registeredIed(registration) === subscriber.ied,
	)
	if (await namesSubscriber({ context, registrations: ofIed, subscriber })) return { kind: 'none' }
	if (controlBlock.record.tagName !== REPORT_CONTROL_TAG) {
		const [named] = ofIed
		if (named) return { kind: 'widen', registration: named as IedNode<'IEDName'> }
		return { kind: 'add-iedname', apRef: undefined }
	}
	return planClient({ context, controlBlock, extRef, apRef: apRefOf(ofIed[0]) })
}

/** A `ClientLN` for the logical node of the ExtRef, unless the block serves its clients already. */
async function planClient(
	params: PlanSubscriberRegistrationParams & { apRef: string | undefined },
): Promise<RegistrationPlan> {
	const { context, controlBlock, extRef, apRef } = params
	const iedSection = await context.iedSection()
	const logicalNode = iedSection.logicalNodes.find((node) => node.record.id === extRef.ln?.id)
	const parts = logicalNode && targetTupleParts(logicalNode)
	// the ExtRef sits in a logical node of an IED of the section: both are always found
	invariant(logicalNode && parts, {
		key: 'ASSERTION_FAILED',
		detail: `the logical node holding the <ExtRef> "${extRef.record.id}" has no address`,
	})
	const [container] = await context.query.getChildren(controlBlock.ref, CLIENTS_CONTAINER_TAG)
	const clients = controlBlock.registrations.length
	const max = container ? maxClientsOf({ record: container }) : DEFAULT_MAX_CLIENTS
	if (clients + 1 > max) return { kind: 'full' }
	return {
		kind: 'add-client',
		apRef,
		container:
			container && ({ tagName: CLIENTS_CONTAINER_TAG, id: container.id } as Scl.Ref<'RptEnabled'>),
		parts,
		lnUuid: iedSection.uuidById.get(logicalNode.record.id),
	}
}

/** Whether one of the registrations names the subscriber (its logical node, its logical device or its IED). */
async function namesSubscriber(params: {
	context: PlanSubscriberRegistrationParams['context']
	registrations: readonly ControlBlockNode['registrations'][number][]
	subscriber: Subscriber
}): Promise<boolean> {
	const { context, registrations, subscriber } = params
	for (const registration of registrations) {
		if ((await registrationPrecision({ context, registration, subscriber })) !== undefined)
			return true
	}
	return false
}

/** The IED a registration names, by name. */
function registeredIed(
	registration: ControlBlockNode['registrations'][number],
): string | undefined {
	const { record, ancestry } = registration
	const [pair] = TUPLE_REFERENCE_PAIRS[record.tagName as keyof typeof TUPLE_REFERENCE_PAIRS] ?? []
	return pair ? iedNameOf({ role: pair.tuple.ied, record, ancestry }) : undefined
}

/** The access point a registration names. */
function apRefOf(
	registration: ControlBlockNode['registrations'][number] | undefined,
): string | undefined {
	return registration
		? readAttribute({
				record: registration.record,
				name: REGISTRATION_AP_REF_ATTRIBUTE,
				defaults: 'none',
			}) || undefined
		: undefined
}
