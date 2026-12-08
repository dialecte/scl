import type {
	CopyRegistration,
	PlanCopyRegistrationsParams,
	RegistrationApRef,
	RegistrationBlock,
} from './plan-copy-registrations.types'

/**
 * The registrations an IED copy takes on the control blocks its kept inputs name, one per block, decided from what the
 * source blocks list and allow: the same plan serves the report and the apply. A report block registers all the
 * subscribed logical nodes or none: one place short of them, the block is `full`. A block whose access point cannot be
 * settled registers nothing (`unsettled`): its inputs fall back to the drop shape.
 *
 * The access point a registration names is settled in this order: the one the writer's rule settles (as a subscribe does),
 * then the one the original's registration on the block names when it is a candidate, then the single candidate, else
 * `unsettled`.
 */
// dialecte-allow duplicate-read: the subscriber of the dataflow plan is read from the source's input, which cannot predict the copy
export function planCopyRegistrations(params: PlanCopyRegistrationsParams): CopyRegistration[] {
	const { subscriber, blocks } = params
	return blocks.filter((block) => !block.listed.includes(subscriber.name)).map(registrationOf)
}

/** What the copy takes on one block: nothing written when the publisher is fixed, the block full or no access point settled. */
function registrationOf(block: RegistrationBlock): CopyRegistration {
	const { block: identity, publisher, clients, subscribedLogicalNodes } = block
	if (publisher.engRight === 'fix') return nothingWritten({ block: identity, kind: 'fixed' })
	if (clients && clients.held + subscribedLogicalNodes.length > clients.max) {
		return nothingWritten({ block: identity, kind: 'full' })
	}
	const apRef = settledApRef(block.apRef)
	if (apRef === undefined) return nothingWritten({ block: identity, kind: 'unsettled' })
	return clients
		? { block: identity, kind: 'client', apRef, logicalNodes: subscribedLogicalNodes }
		: { block: identity, kind: 'iedname', apRef, logicalNodes: [] }
}

/** A registration that writes nothing, for the reason its kind says. */
function nothingWritten(params: {
	block: RegistrationBlock['block']
	kind: 'fixed' | 'full' | 'unsettled'
}): CopyRegistration {
	return { ...params, logicalNodes: [] }
}

/** The access point a registration names: see `planCopyRegistrations`; `undefined` when none can be named. */
function settledApRef(apRef: RegistrationApRef): string | undefined {
	if (apRef.settled !== undefined) return apRef.settled
	if (apRef.original !== undefined && apRef.candidates.includes(apRef.original))
		return apRef.original
	return apRef.candidates.length === 1 ? apRef.candidates[0] : undefined
}
