import { ADDRESSED_CONTROL_BLOCK_TAGS } from './place-ied-communication.constants'

import { TUPLE_REFERENCE_PAIRS } from '@/v2019C1/constants/reference-pairs'
import { extRefsByControlBlockOf } from '@/v2019C1/extensions/dataflow/query/ext-refs-by-control-block'
import { readIedSection } from '@/v2019C1/extensions/dataflow/query/ied-section'
import { iedNameOf } from '@/v2019C1/extensions/reference/query/ied-tuple/ied-name-of'
import { readAttribute } from '@/v2019C1/helpers'

import type {
	AddressedControlBlocks,
	WithConnectionSubscribersParams,
} from './connection-subscribers.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { TupleReferencePair } from '@/v2019C1/constants/reference-pairs.types'
import type {
	ControlBlockNode,
	IedNode,
	IedSection,
} from '@/v2019C1/extensions/dataflow/query/ied-section.types'
import type {
	ControlBlockSubscriber,
	DecisionGroup,
	DiffNode,
} from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type * as Core from '@dialecte/core'
import type { AnyRawRecord } from '@dialecte/core'

/**
 * The groups, each changing an address value of a `GSE` or an `SMV` the project holds with the IEDs subscribing the
 * control block it addresses (`subscribedBy`): their inputs naming it, and its registrations of them. The block is the
 * IED's of the address's `cbUuid`, else of its `ldInst` and `cbName`. The project's IED section is read once, and only
 * when such a group is reported; every other group is returned as it is.
 */
export async function withConnectionSubscribers(
	query: Core.Query<Config>,
	params: WithConnectionSubscribersParams,
): Promise<DecisionGroup[]> {
	const { sourceQuery, instanceId, groups, contributions } = params
	const holders: AddressedControlBlocks = new Map(
		contributions.flatMap((root) => addressedBlocksOf({ node: root, holder: undefined })),
	)
	const addressing = groups.filter((group) => holderOf({ group, holders }))
	if (addressing.length === 0) return groups
	const refs = [...new Map([...holders.values()].map((ref) => [ref.id, ref])).values()]
	const records = (await sourceQuery.any.getRecords(refs)).filter(
		(record): record is NonNullable<typeof record> => Boolean(record),
	)
	const holderRecords = new Map(records.map((record) => [record.id, record]))
	const iedSection = await readIedSection(query)
	const inputsByBlock = extRefsByControlBlockOf({ iedSection })
	return groups.map(function withSubscribers(group): DecisionGroup {
		const holder = holderOf({ group, holders })
		const record = holder ? holderRecords.get(holder.id) : undefined
		const block = record ? blockOf({ record, instanceId, iedSection }) : undefined
		if (!block) return group
		const subscribedBy = subscribersOf({
			block,
			inputs: inputsByBlock.get(block.record.id) ?? [],
			iedSection,
		})
		return { ...group, subscribedBy }
	})
}

/**
 * Each changed `P` (modified or added) below the `Address` of a `GSE` or an `SMV`: its source record id, with that
 * holder's source ref.
 */
function addressedBlocksOf(params: {
	node: DiffNode
	holder: Scl.Ref<'GSE' | 'SMV'> | undefined
}): [string, Scl.Ref<'GSE' | 'SMV'>][] {
	const { node } = params
	const holder = holderRefOf(node) ?? params.holder
	const changed = node.change === 'modified' || node.change === 'added'
	const own: [string, Scl.Ref<'GSE' | 'SMV'>][] =
		node.tagName === 'P' && changed && holder && node.sourceRef?.id
			? [[node.sourceRef.id, holder]]
			: []
	return [...own, ...node.children.flatMap((child) => addressedBlocksOf({ node: child, holder }))]
}

/** The source ref of a `GSE` or an `SMV` node. */
function holderRefOf(node: DiffNode): Scl.Ref<'GSE' | 'SMV'> | undefined {
	const id = node.sourceRef?.id
	if (!id) return undefined
	if (node.tagName === 'GSE') return { tagName: 'GSE', id }
	if (node.tagName === 'SMV') return { tagName: 'SMV', id }
	return undefined
}

/** The `GSE` or `SMV` whose address the group's primary changes, if any. */
function holderOf(params: {
	group: DecisionGroup
	holders: AddressedControlBlocks
}): Scl.Ref<'GSE' | 'SMV'> | undefined {
	const { primary } = params.group
	if (primary.tagName !== 'P' || !primary.sourceRef?.id) return undefined
	return params.holders.get(primary.sourceRef.id)
}

/** The project IED's control block an address is for: by its `cbUuid`, else by its `ldInst` and `cbName`. */
function blockOf(params: {
	record: AnyRawRecord
	instanceId: string
	iedSection: IedSection
}): ControlBlockNode | undefined {
	const { record, instanceId, iedSection } = params
	const tagName = ADDRESSED_CONTROL_BLOCK_TAGS.get(record.tagName)
	const cbUuid = readAttribute({ record, name: 'cbUuid', defaults: 'none' })
	const byUuid = cbUuid ? iedSection.controlBlocksByUuid.get(cbUuid) : undefined
	if (byUuid?.ied.id === instanceId && byUuid.record.tagName === tagName) return byUuid
	const ldInst = readAttribute({ record, name: 'ldInst', defaults: 'none' })
	const cbName = readAttribute({ record, name: 'cbName', defaults: 'none' })
	return [...iedSection.controlBlocks.values()].find(function isAddressed(block) {
		const ldevice = block.ancestry.findLast((ancestor) => ancestor.id === block.ldevice?.id)
		return (
			block.ied.id === instanceId &&
			block.record.tagName === tagName &&
			readAttribute({ record: block.record, name: 'name', defaults: 'none' }) === cbName &&
			(ldevice ? readAttribute({ record: ldevice, name: 'inst', defaults: 'none' }) : undefined) ===
				ldInst
		)
	})
}

/** The IEDs subscribing a control block, in the document's order: their inputs naming it, its registrations of them. */
function subscribersOf(params: {
	block: ControlBlockNode
	inputs: readonly IedNode<'ExtRef'>[]
	iedSection: IedSection
}): ControlBlockSubscriber[] {
	const { block, inputs, iedSection } = params
	const registered = block.registrations.flatMap(function registeredIed(registration) {
		const ied = registeredIedOf({ registration, iedSection })
		return ied ? [{ ied, registration }] : []
	})
	return [...iedSection.iedByName.values()].flatMap(function subscriberOf(ied) {
		const own = inputs.filter((input) => input.ied.id === ied.id)
		const registrations = registered.filter((entry) => entry.ied.id === ied.id)
		if (own.length === 0 && registrations.length === 0) return []
		return [
			{
				ied: { tagName: 'IED', id: ied.id },
				inputs: own.map((input) => ({ tagName: input.record.tagName, id: input.record.id })),
				registrations: registrations.map(({ registration }) => ({
					tagName: registration.record.tagName,
					id: registration.record.id,
				})),
			},
		]
	})
}

/** The IED a registration (an `IEDName`, a `ClientLN`) names, by the name its tuple reads. */
function registeredIedOf(params: {
	registration: IedNode<'IEDName' | 'ClientLN'>
	iedSection: IedSection
}): Scl.Ref<'IED'> | undefined {
	const { record, ancestry } = params.registration
	const pairs: readonly TupleReferencePair[] =
		record.tagName === 'ClientLN' ? TUPLE_REFERENCE_PAIRS.ClientLN : TUPLE_REFERENCE_PAIRS.IEDName
	const [pair] = pairs
	const name = pair ? iedNameOf({ role: pair.tuple.ied, record, ancestry }) : undefined
	return name ? params.iedSection.iedByName.get(name) : undefined
}
