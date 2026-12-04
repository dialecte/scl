import { companionsToSubscribe } from '../query/companions-to-subscribe'
import { createDataflowContext } from '../query/dataflow-context'
import { describeDocument } from '../query/describe-document'
import { isOwnFixIed, readProjectId } from '../query/own-fix-ied'
import { planSubscriberRegistration } from '../query/plan-subscriber-registration'
import { resolveSignalLogicalNode } from '../query/resolve-signal-logical-node'
import { signalsByElement } from '../query/signals-by-element'
import { guardBinding, guardRegistration, readSubscribed } from './subscribe-guards'
import { settleApRef, writeBinding, writeRegistration } from './subscribe-writes'

import type { SubscribeParams, SubscribeResult } from './subscribe.types'
import type { Config } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'

/**
 * Transaction extension: binds an ExtRef to a control block of its publisher, with the ExtRefs implementing the same data
 * object in its logical node unless `withCompanions: false`, and registers the subscriber on the control block. The
 * ExtRef gets the service of the control block, the names (and uuid) of the control block and, when the logical node of
 * its data has a uuid, that uuid; its internal address and expected data are left as they are. The registration is one
 * per subscriber: an `IEDName` for the IED of a GOOSE / SV control block (one naming only another logical device or node
 * of the IED is widened to the IED), a `ClientLN` (with the uuid of its logical node) for the logical node of a report,
 * none past `RptEnabled@max`, none in a report control block of a fix IED the project exported itself. It
 * names the access point of the subscriber on the subnetwork of the publisher's connection (the best available one of
 * the import rule), else the result lists what
 * to decide (`mustDecide`) and nothing is written. The configuration revision and the data set are never changed: the
 * data must be in the data set already. Binding an ExtRef already bound to the control block writes nothing. Refused,
 * nothing written, as `DATAFLOW_SUBSCRIBE_REFUSED` says.
 *
 * @intent subscribe an ExtRef to a control block, bind an input to GOOSE/SV/report data, register a subscriber on a control block
 */
// dialecte-allow duplicate-read, shared-export-changed: a verb of the dataflow extension, used by its tests and its consumers
export async function subscribe(
	tx: Core.Transaction<Config>,
	params: SubscribeParams,
): Promise<SubscribeResult> {
	const { withCompanions = true } = params
	const context = createDataflowContext(tx)
	const iedSection = await context.iedSection()
	const { input, controlBlock } = readSubscribed({ iedSection, ...params })
	const { alreadyBound, entries } = await guardBinding({ context, input, controlBlock })
	if (alreadyBound) return emptySubscribeResult()

	const dataflows = await describeDocument({ context })
	const signalOf = signalsByElement({ dataflows })
	const companions = withCompanions
		? await companionsToSubscribe({ context, extRef: input, controlBlock, entries, signalOf })
		: []
	const plan = await planSubscriberRegistration({ context, controlBlock, extRef: input })
	const projectId = plan.kind === 'add-client' ? await readProjectId(tx) : undefined
	const exported = isOwnFixIed({ ancestry: controlBlock.ancestry, projectId })
	guardRegistration({ plan, extRef: input.ref, controlBlock, exported })

	const apRef = await settleApRef({ tx, iedSection, plan, controlBlock, extRef: input })
	if (apRef.mustDecide) return { ...emptySubscribeResult(), mustDecide: [apRef.mustDecide] }

	const publisher = await resolveSignalLogicalNode({ element: input, context })
	const publisherUuid = publisher && iedSection.uuidById.get(publisher.record.id)
	const binding = [input, ...companions]
	await writeBinding({ tx, binding, controlBlock, entries, publisherUuid })
	const registrations = await writeRegistration({
		tx,
		plan,
		controlBlock,
		subscriber: input,
		apRef: apRef.apRef,
	})
	return { bound: binding.map((node) => node.ref), registrations, mustDecide: [] }
}

/** The result of a subscribe that changes nothing. */
export function emptySubscribeResult(): SubscribeResult {
	return { bound: [], registrations: [], mustDecide: [] }
}
