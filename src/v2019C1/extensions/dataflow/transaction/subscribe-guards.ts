import { isFixed } from '../query/plan-subscription-bookkeeping'
import { resolveControlBlockInSection } from '../query/resolve-control-block'
import { dataSetEntriesOf, subscribeRefusalOf } from '../query/subscribe-refusal'

import { invariant } from '@dialecte/core/utils'

import { SCL_ERRORS } from '@/v2019C1/errors'

import type { DataflowContext } from '../query/dataflow-context.types'
import type { ControlBlockNode, IedNode, IedSection } from '../query/ied-section.types'
import type { RegistrationPlan } from '../query/plan-subscriber-registration.types'
import type { SubscribeRefusalMeta, SubscribeRefusalReason } from './subscribe.types'
import type { Scl } from '@/v2019C1/config'

/** The parameters of an `invariant` refusing a subscribe with `reason`. */
function refusalOf(params: {
	extRef: Scl.Ref<'ExtRef'>
	reason: SubscribeRefusalReason
	detail: string
}) {
	const { extRef, reason, detail } = params
	const meta: SubscribeRefusalMeta = { reason, extRef }
	return { key: SCL_ERRORS.DATAFLOW_SUBSCRIBE_REFUSED, meta, detail }
}

/** The ExtRef and the control block given, as the IED section holds them; refused as not found when either is not. */
export function readSubscribed(params: {
	iedSection: IedSection
	extRef: Scl.Ref<'ExtRef'>
	controlBlock: Scl.Ref<Scl.ElementsOf>
}): { input: IedNode<'ExtRef'>; controlBlock: ControlBlockNode } {
	const { iedSection, extRef: ref, controlBlock: blockRef } = params
	const input = iedSection.implementations.get(ref.id)
	invariant(input?.record.tagName === 'ExtRef', {
		key: 'ELEMENT_NOT_FOUND',
		ref,
		detail: `the <ExtRef> "${ref.id}" is not an input of an IED`,
	})
	const controlBlock = iedSection.controlBlocks.get(blockRef.id ?? '')
	invariant(controlBlock, {
		key: 'ELEMENT_NOT_FOUND',
		ref: blockRef,
		detail: `the <${blockRef.tagName}> "${blockRef.id}" is not a control block of an IED`,
	})
	return { input: input as IedNode<'ExtRef'>, controlBlock }
}

/**
 * Whether the ExtRef names the control block already (nothing to do); refused when its IED may not be changed, it names
 * another control block, or it cannot be bound to this one (see `subscribeRefusalOf`).
 */
export async function guardBinding(params: {
	context: DataflowContext
	input: IedNode<'ExtRef'>
	controlBlock: ControlBlockNode
}): Promise<{ alreadyBound: boolean; entries: IedNode<'FCDA'>[] }> {
	const { context, input, controlBlock } = params
	const extRef = input.ref
	invariant(
		!isFixed({ ancestry: input.ancestry }),
		refusalOf({
			extRef,
			reason: 'eng-right-fix',
			detail: `the <IED> holding the <ExtRef> "${extRef.id}" has the engineering right fix`,
		}),
	)
	const iedSection = await context.iedSection()
	const bound = resolveControlBlockInSection({ extRef: input, iedSection })
	invariant(
		!bound || bound.record.id === controlBlock.record.id,
		refusalOf({
			extRef,
			reason: 'already-bound',
			detail: `the <ExtRef> "${extRef.id}" names another control block already`,
		}),
	)
	const unusedData = await context.unusedDataSection()
	const entries = dataSetEntriesOf({ controlBlock, unusedData })
	if (bound) return { alreadyBound: true, entries }
	const reason = subscribeRefusalOf({ extRef: input, controlBlock, entries })
	if (reason)
		invariant(
			false,
			refusalOf({
				extRef,
				reason,
				detail: `the <ExtRef> "${extRef.id}" cannot be bound: ${reason}`,
			}),
		)
	return { alreadyBound: false, entries }
}

/**
 * Whether the registration a plan writes is one the commit allows inside a fix IED (6.md:4543: free control block
 * instances): none, a new `IEDName`, or a new `ClientLN` in an `RptEnabled` the control block holds already.
 */
function writesAllowedInFixIed(params: { plan: RegistrationPlan }): boolean {
	const { plan } = params
	if (plan.kind === 'none' || plan.kind === 'add-iedname') return true
	return plan.kind === 'add-client' && plan.container !== undefined
}

/** Refused when the registration the plan needs cannot be written: no free client instance, no client address, or a fix publisher it may not be written in. */
export function guardRegistration(params: {
	plan: RegistrationPlan
	extRef: Scl.Ref<'ExtRef'>
	controlBlock: ControlBlockNode
	/** The publisher is a fix IED the project exported itself (see `isOwnFixIed`). */
	exported: boolean
}): void {
	const { plan, extRef, controlBlock, exported } = params
	invariant(
		plan.kind !== 'full',
		refusalOf({
			extRef,
			reason: 'rpt-enabled-full',
			detail: `the <${controlBlock.record.tagName}> has no free client instance`,
		}),
	)
	invariant(
		plan.kind !== 'unaddressable',
		refusalOf({
			extRef,
			reason: 'client-not-addressable',
			detail: `the logical node holding the <ExtRef> "${extRef.id}" has no address a <ClientLN> can name`,
		}),
	)
	invariant(
		!(exported && plan.kind === 'add-client'),
		refusalOf({
			extRef,
			reason: 'publisher-owner-fix',
			detail:
				'the <IED> holding the control block is a fix IED of this project: it takes no client in its report control blocks',
		}),
	)
	invariant(
		!isFixed({ ancestry: controlBlock.ancestry }) || writesAllowedInFixIed({ plan }),
		refusalOf({
			extRef,
			reason: 'publisher-eng-right-fix',
			detail: 'the <IED> holding the control block has the engineering right fix',
		}),
	)
}
