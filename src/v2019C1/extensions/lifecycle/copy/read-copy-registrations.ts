import { planCopyRegistrations } from './plan-copy-registrations'
import { OUTPUT_PAIR } from './read-copy-registrations.constants'

import {
	CLIENTS_CONTAINER_TAG,
	DEFAULT_MAX_CLIENTS,
} from '@/v2019C1/extensions/dataflow/constants/subscribe.constants'
import { chooseApRef } from '@/v2019C1/extensions/dataflow/query/choose-ap-ref'
import { createDataflowContext } from '@/v2019C1/extensions/dataflow/query/dataflow-context'
import { maxClientsOf } from '@/v2019C1/extensions/dataflow/query/max-clients-of'
import { readConnectedAps } from '@/v2019C1/extensions/dataflow/query/read-connected-aps'
import { resolveControlBlockInSection } from '@/v2019C1/extensions/dataflow/query/resolve-control-block'
import { outputHoldsNothingOfItsOwn } from '@/v2019C1/extensions/lifecycle/layers/reference-closure/output-holds-nothing-of-its-own'
import { ownIedName } from '@/v2019C1/extensions/reference/query/ied-tuple/own-ied-name'
import { referrerTupleAddress } from '@/v2019C1/extensions/reference/query/ied-tuple/referrer-tuple-address'
import { readAttribute } from '@/v2019C1/helpers'

import type {
	CopyReferenceRow,
	CopyRegistrations,
	ReadCopyRegistrationsParams,
} from './describe-ied-copy.types'
import type { RegistrationBlock } from './plan-copy-registrations.types'
import type { Config } from '@/v2019C1/config'
import type {
	ControlBlockNode,
	IedNode,
	IedSection,
} from '@/v2019C1/extensions/dataflow/query/ied-section.types'
import type { ConnectedApNode } from '@/v2019C1/extensions/dataflow/query/read-connected-aps.types'
import type { InstanceDiff, ReportWarning } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type * as Core from '@dialecte/core'

/**
 * What the copy of an IED takes on the control blocks of the IEDs its inputs name (`planCopyRegistrations`), whether or not
 * the consumer keeps those inputs: the report says it on each input row, the apply writes it when they are kept. A block
 * that cannot register the copy (`full`, `fixed`, or no access point to name) is warned of (the description keeps the
 * warning once the inputs are kept; before, the row's `registration.kind` tells it), and its inputs are the ones that fall
 * back to the drop shape. A row's effect is the drop shape's: an input without internal address and an output holding
 * nothing but its binding are `deleted`, any other `cleared`. Reads the control blocks' clients and the connections once, when an input names one.
 */
export async function readCopyRegistrations(
	query: Core.Query<Config>,
	params: ReadCopyRegistrationsParams,
): Promise<{ rows: CopyReferenceRow[]; registrations: CopyRegistrations }> {
	const { plan, sourceSection, destinationSection } = params
	const bound = plan.references.filter(
		(reference) =>
			reference.class === 'present' &&
			(reference.family === 'input' || reference.family === 'output'),
	)
	const holders = bound.flatMap(function nodeOf(reference) {
		const node = sourceSection.implementations.get(reference.holder.id ?? '')
		// IEDs copied as one set share a plan: each reads the references its own IED holds
		return node && node.ied.id === params.ref.id ? [{ reference, node }] : []
	})
	const byBlock = new Map<string, { block: ControlBlockNode; inputs: IedNode<'ExtRef'>[] }>()
	const blockOfInput = new Map<string, ControlBlockNode>()
	for (const { reference, node } of holders) {
		if (reference.family !== 'input') continue
		const extRef = node as IedNode<'ExtRef'>
		const block = resolveControlBlockInSection({ extRef, iedSection: destinationSection })
		if (!block) continue
		blockOfInput.set(extRef.record.id, block)
		const entry = byBlock.get(block.record.id) ?? { block, inputs: [] }
		byBlock.set(block.record.id, { block, inputs: [...entry.inputs, extRef] })
	}
	const blocks = await registrationBlocks(query, { ...params, entries: [...byBlock.values()] })
	const registrations = planCopyRegistrations({
		subscriber: { name: params.claim.proposal },
		blocks,
	})
	const kindOf = new Map(
		registrations.map((registration) => [registration.block.id, registration.kind]),
	)
	const unwritten = new Set(
		registrations.flatMap((registration) =>
			registration.kind === 'iedname' || registration.kind === 'client'
				? []
				: [registration.block.id],
		),
	)
	const fallback = new Set(
		[...blockOfInput].flatMap(([inputId, block]) =>
			unwritten.has(block.record.id) ? [inputId] : [],
		),
	)
	const fallbackSupervisions = await supervisionsOfUnwrittenBlocks({
		sourceQuery: params.sourceQuery,
		ref: params.ref,
		sourceSection,
		blocks: [...byBlock.values()].filter(({ block }) => unwritten.has(block.record.id)),
	})
	const rows = holders.flatMap(function rowOf({ reference, node }): CopyReferenceRow[] {
		const family = reference.family === 'input' ? 'input' : 'output'
		const block = blockOfInput.get(node.record.id)
		const target =
			family === 'input'
				? block && { tagName: block.record.tagName, id: block.record.id }
				: outputTarget({ node, section: destinationSection })
		if (!target) return []
		const intAddr = readAttribute({ record: node.record, name: 'intAddr', defaults: 'none' })
		const kind = block && kindOf.get(block.record.id)
		return [
			{
				family,
				holder: { tagName: node.record.tagName, id: node.record.id },
				target,
				effect: droppedWhole({ family, record: node.record, intAddr }) ? 'deleted' : 'cleared',
				...(kind && block ? { registration: { controlBlock: target, kind } } : {}),
			},
		]
	})
	const holderLogicalNodeIds = new Set(
		holders.flatMap(({ node }) => (node.ln ? [node.ln.id ?? ''] : [])),
	)
	const subscriberOf = new Map(
		sourceSection.logicalNodes
			.filter((logicalNode) => holderLogicalNodeIds.has(logicalNode.record.id))
			.map((logicalNode) => [logicalNode.record.id, logicalNode] as const),
	)
	const warnings = registrations.flatMap(function warnOf(registration): ReportWarning[] {
		if (registration.kind === 'iedname' || registration.kind === 'client') return []
		return [
			{
				code: 'input-not-registered',
				reason: registration.kind === 'unsettled' ? 'access-point' : registration.kind,
				controlBlock: registration.block,
			},
		]
	})
	return {
		rows,
		registrations: {
			registrations,
			blocks: new Map([...byBlock].map(([id, { block }]) => [id, block])),
			subscriberOf,
			fallback,
			fallbackSupervisions,
			warnings,
		},
	}
}

/** Whether the drop shape leaves a holder out whole: an input without internal address, an output naming its signal only. */
function droppedWhole(params: {
	family: 'input' | 'output'
	record: Core.AnyRawRecord
	intAddr: string
}): boolean {
	const { family, record, intAddr } = params
	return family === 'input' ? !intAddr : outputHoldsNothingOfItsOwn({ record })
}

/**
 * The values of the copy's supervisions of the blocks that cannot register it (record ids): the copy holds the supervision
 * the original holds, of the same block, in one document and from another (a supervision kept because the project holds
 * its block follows its input, so one whose input falls back to its address is cleared with it).
 */
async function supervisionsOfUnwrittenBlocks(params: {
	sourceQuery: Core.Query<Config>
	sourceSection: IedSection
	ref: ReadCopyRegistrationsParams['ref']
	blocks: readonly { block: ControlBlockNode; inputs: readonly IedNode<'ExtRef'>[] }[]
}): Promise<ReadonlySet<string>> {
	const { sourceQuery, sourceSection, ref, blocks } = params
	if (blocks.length === 0) return new Set()
	const index = await createDataflowContext(sourceQuery).supervisionIndex()
	return new Set(
		blocks.flatMap(({ block, inputs }) => {
			// the block of the source, resolved from the input that names it (its names and uuids are the source's own); the
			// destination's block only for an input naming one the source lacks
			const sourceBlocks = inputs.flatMap((extRef) => {
				const resolved = resolveControlBlockInSection({ extRef, iedSection: sourceSection })
				return resolved ? [resolved] : []
			})
			return (sourceBlocks.length > 0 ? sourceBlocks : [block]).flatMap((controlBlock) => {
				const supervision = index.supervisionOf({ controlBlock, subscriber: ref })
				return supervision ? [supervision.val.id] : []
			})
		}),
	)
}

/** The logical node an output names, in the section: by its uuid, else by its names. */
function outputTarget(params: {
	node: IedNode<'ExtRef' | 'ExtCtrl'>
	section: IedSection
}): { tagName: string; id: string } | undefined {
	const { node, section } = params
	const { record, ancestry } = node
	const uuid = readAttribute({ record, name: OUTPUT_PAIR.attribute.uuid, defaults: 'none' })
	const address = referrerTupleAddress({ pair: OUTPUT_PAIR, record, ancestry })
	const logicalNode =
		(uuid ? section.lnsByUuid.get(uuid) : undefined) ??
		(address ? section.lnsByAddress.get(address) : undefined)
	return logicalNode && { tagName: logicalNode.record.tagName, id: logicalNode.record.id }
}

/** The control blocks the inputs name, as `planCopyRegistrations` reads them. */
async function registrationBlocks(
	query: Core.Query<Config>,
	params: ReadCopyRegistrationsParams & {
		entries: readonly { block: ControlBlockNode; inputs: readonly IedNode<'ExtRef'>[] }[]
	},
): Promise<RegistrationBlock[]> {
	const { entries, claim, sourceSection, ref } = params
	if (entries.length === 0) return []
	const connections = await readCopyConnections(query, params)
	const subscriberAccessPoints =
		sourceSection.accessPointNamesByIed.get(ref.id ?? '') ?? new Set<string>()
	const containers = await query.any.getChildrenOfEach(
		entries
			.filter(({ block }) => block.record.tagName === 'ReportControl')
			.map(({ block }) => block.ref),
		{ tagName: CLIENTS_CONTAINER_TAG },
	)
	const containerOf = new Map(
		entries
			.filter(({ block }) => block.record.tagName === 'ReportControl')
			.map(({ block }, at) => [block.record.id, containers[at]?.[0]] as const),
	)
	return entries.map(function blockOf({ block, inputs }): RegistrationBlock {
		const publisher = ownIedName({ ancestry: block.ancestry }) ?? ''
		const ied = block.ancestry.find((record) => record.tagName === 'IED')
		const engRight = ied && readAttribute({ record: ied, name: 'engRight', defaults: 'none' })
		const choice = chooseApRef({
			controlBlock: block,
			publisher,
			subscriber: claim.proposal,
			subscriberAccessPoints,
			connections,
		})
		const original = block.registrations.find((registration) =>
			namesIed({ registration, name: claim.sourceName }),
		)
		const container = containerOf.get(block.record.id)
		return {
			block: {
				tagName: block.record.tagName as RegistrationBlock['block']['tagName'],
				id: block.record.id,
			},
			publisher: {
				name: publisher,
				...(engRight === 'fix' || engRight === 'dataflow' ? { engRight } : {}),
			},
			listed: block.registrations.flatMap((registration) => registeredName({ registration })),
			...(block.record.tagName === 'ReportControl'
				? {
						clients: {
							max: container ? maxClientsOf({ record: container }) : DEFAULT_MAX_CLIENTS,
							held: block.registrations.length,
						},
					}
				: {}),
			subscribedLogicalNodes: uniqueLogicalNodes({ inputs, section: sourceSection }),
			apRef: {
				...('candidates' in choice
					? { candidates: choice.candidates }
					: { settled: choice.apRef, candidates: [] }),
				...(original ? { original: apRefOf(original) } : {}),
			},
		}
	})
}

/** The logical nodes holding the inputs, each once. */
function uniqueLogicalNodes(params: {
	inputs: readonly IedNode<'ExtRef'>[]
	section: IedSection
}): RegistrationBlock['subscribedLogicalNodes'] {
	const ids = new Set(params.inputs.flatMap(({ ln }) => (ln ? [ln.id ?? ''] : [])))
	return params.section.logicalNodes
		.filter((node) => ids.has(node.record.id))
		.map((node) => node.ref as RegistrationBlock['subscribedLogicalNodes'][number])
}

/** Whether a registration names the IED. */
function namesIed(params: {
	registration: IedNode<'IEDName' | 'ClientLN'>
	name: string
}): boolean {
	return registeredName({ registration: params.registration }).includes(params.name)
}

/** The IED a registration names. */
function registeredName(params: { registration: IedNode<'IEDName' | 'ClientLN'> }): string[] {
	const { record } = params.registration
	const name =
		record.tagName === 'IEDName'
			? record.value
			: readAttribute({ record, name: 'iedName', defaults: 'none' })
	return name ? [name] : []
}

/** The access point a registration names. */
function apRefOf(registration: IedNode<'IEDName' | 'ClientLN'>): string | undefined {
	return (
		readAttribute({ record: registration.record, name: 'apRef', defaults: 'none' }) || undefined
	)
}

/**
 * The connections of the project and the ones the copy brings, named for it: the original's, each on the subnetwork the
 * copy lands on (the same one inside a document; in another, the one the placement of the connections pairs it with).
 */
async function readCopyConnections(
	query: Core.Query<Config>,
	params: ReadCopyRegistrationsParams,
): Promise<ConnectedApNode[]> {
	const { sourceQuery, claim, copySource } = params
	const project = await readConnectedAps(query)
	const original = copySource === 'same-document' ? project : await readConnectedAps(sourceQuery)
	const landing =
		copySource === 'same-document' ? undefined : subNetworkLandings(params.communicationDiff)
	const own = original.flatMap(function copied(connection): ConnectedApNode[] {
		if (connection.iedName !== claim.sourceName) return []
		const subNetwork = landing ? landing.get(connection.subNetwork) : connection.subNetwork
		return subNetwork ? [{ ...connection, iedName: claim.proposal, subNetwork }] : []
	})
	return [...project, ...own]
}

/**
 * The subnetwork of the project each subnetwork of the source lands on (record id to record id): the one the placement
 * of the connections pairs it with, as its own diff tells (lineage first, then name), not a second matching.
 */
function subNetworkLandings(
	communicationDiff: InstanceDiff | undefined,
): ReadonlyMap<string, string> {
	const subNetworks =
		communicationDiff?.root.children.filter(({ tagName }) => tagName === 'SubNetwork') ?? []
	return new Map(
		subNetworks.flatMap(({ sourceRef, instanceRef }) =>
			sourceRef?.id && instanceRef?.id ? [[sourceRef.id, instanceRef.id] as const] : [],
		),
	)
}
