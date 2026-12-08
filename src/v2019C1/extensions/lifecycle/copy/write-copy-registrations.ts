import { keptFamilies } from './plan-ied-copy'

import { CLIENTS_CONTAINER_TAG } from '@/v2019C1/extensions/dataflow/constants/subscribe.constants'
import { writeRegistration } from '@/v2019C1/extensions/dataflow/transaction/subscribe-writes'
import { targetTupleParts } from '@/v2019C1/extensions/reference/query/ied-tuple/target-tuple-address'
import { readAttribute } from '@/v2019C1/helpers'

import type { WriteCopyRegistrationsParams } from './apply-ied-copy.types'
import type { Config, Scl } from '@/v2019C1/config'
import type {
	ControlBlockNode,
	IedNode,
} from '@/v2019C1/extensions/dataflow/query/ied-section.types'
import type { RegistrationPlan } from '@/v2019C1/extensions/dataflow/query/plan-subscriber-registration.types'
import type * as Core from '@dialecte/core'

/**
 * The registrations a copy keeping its inputs takes on the control blocks of the IEDs they name, written on those blocks
 * as the plan says (`planCopyRegistrations`): an `IEDName` on a GOOSE or sampled value block, a `ClientLN` per logical
 * node of the copy on a report block. Nothing when the consumer drops the inputs; a block the plan cannot register the
 * copy on writes nothing.
 */
export async function writeCopyRegistrations(
	tx: Core.Transaction<Config>,
	params: WriteCopyRegistrationsParams,
): Promise<void> {
	const { copy, registrations, decisions, cloneMappings } = params
	if (!keptFamilies(decisions).has('input')) return
	const copyRecord = await tx.getRecord(copy.placed)
	if (!copyRecord) return
	// the subscriber of an `IEDName` is named by the IED holding it: the copy, under the name it took
	const subscriber = {
		ref: copy.placed,
		record: copyRecord,
		ancestry: [copyRecord],
		ied: copy.placed,
		ldevice: undefined,
		ln: undefined,
	} as unknown as IedNode<'ExtRef'>
	const copiedRecords = await tx.getRecords(
		cloneMappings.map(({ target }) => target).filter((ref) => ref.tagName !== undefined),
	)
	const copiedById = new Map(
		copiedRecords.flatMap((record) => (record ? [[record.id, record] as const] : [])),
	)
	for (const registration of registrations.registrations) {
		const controlBlock = registrations.blocks.get(registration.block.id)
		if (!controlBlock) continue
		if (registration.kind === 'iedname') {
			await writeRegistration({
				tx,
				plan: { kind: 'add-iedname', apRef: registration.apRef },
				controlBlock,
				subscriber,
				apRef: registration.apRef,
			})
		}
		if (registration.kind !== 'client') continue
		let container = await readClientsContainer(tx, controlBlock.ref)
		for (const logicalNode of registration.logicalNodes) {
			const node = registrations.subscriberOf.get(logicalNode.id ?? '') ?? undefined
			const written = cloneMappings.find(({ source }) => source.id === logicalNode.id)?.target
			const parts = node && targetTupleParts({ record: node.record, ancestry: node.ancestry })
			if (!parts || !written) continue
			const copied = copiedById.get(written.id ?? '')
			const plan: RegistrationPlan = {
				kind: 'add-client',
				apRef: registration.apRef,
				container:
					container &&
					({ tagName: CLIENTS_CONTAINER_TAG, id: container.id } as Scl.Ref<'RptEnabled'>),
				parts: { ...parts, ied: copy.name },
				lnUuid: copied
					? readAttribute({ record: copied, name: 'uuid', defaults: 'none' }) || undefined
					: undefined,
			}
			await writeRegistration({ tx, plan, controlBlock, subscriber, apRef: registration.apRef })
			container ??= await readClientsContainer(tx, controlBlock.ref)
		}
	}
}

/** The clients container of a control block, when it holds one: read again after a write that may have created it. */
async function readClientsContainer(
	tx: Core.Transaction<Config>,
	controlBlock: ControlBlockNode['ref'],
) {
	const [container] = await tx.getChildren(controlBlock, CLIENTS_CONTAINER_TAG)
	return container
}
