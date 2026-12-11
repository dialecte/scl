import { LOGICAL_NODE_TAG_SET } from '@/v2019C1/constants/element-tags.constants'
import { TUPLE_REFERENCE_PAIRS } from '@/v2019C1/constants/reference-pairs'
import {
	REFERENCE_ATTRIBUTES_BY_TAG,
	REFERENCE_UUIDS_BY_TAG,
	TEXT_NAMED_REFERRER_TAGS,
} from '@/v2019C1/extensions/reference/constants/reference-uuids.constants'
import { tuplePairApplies } from '@/v2019C1/extensions/reference/query/ied-tuple/tuple-pair-applies'
import { readAttribute, readAttributes } from '@/v2019C1/helpers'

import type {
	PairReferenceByTargetParams,
	ReferenceFacts,
	TargetIndex,
	TargetIndexes,
} from './pair-by-target.types'
import type { TupleReferencePair } from '@/v2019C1/constants/reference-pairs.types'
import type { AnyTreeRecord } from '@dialecte/core'

/**
 * The tree's elements by `uuid`, and its logical nodes by the address a reference names them by (the `inst` of the
 * logical device above, `prefix`, `lnClass`, `inst`). Read from the tree as held, no query: the readers of a logical
 * node's address elsewhere (`readLogicalNodeKeys`, ...) read the store a level at a time, which the pairing, one walk
 * over trees held, must not.
 */
export function readTargetIndex(params: { tree: AnyTreeRecord }): TargetIndex {
	const byUuid = new Map<string, AnyTreeRecord>()
	const byLogicalNodeAddress = new Map<string, AnyTreeRecord>()
	const pending: { node: AnyTreeRecord; deviceInst: string }[] = [
		{ node: params.tree, deviceInst: '' },
	]
	for (let entry = pending.pop(); entry; entry = pending.pop()) {
		const { node } = entry
		const uuid = readAttribute({ record: node, name: 'uuid', defaults: 'none' })
		if (uuid) byUuid.set(uuid, node)
		const deviceInst =
			node.tagName === 'LDevice'
				? (readAttribute({ record: node, name: 'inst', defaults: 'none' }) ?? '')
				: entry.deviceInst
		if (LOGICAL_NODE_TAG_SET.has(node.tagName)) {
			byLogicalNodeAddress.set(
				addressOf([
					deviceInst,
					readAttribute({ record: node, name: 'prefix', defaults: 'none' }),
					readAttribute({ record: node, name: 'lnClass', defaults: 'none' }),
					readAttribute({ record: node, name: 'inst', defaults: 'none' }),
				]),
				node,
			)
		}
		for (const child of node.tree) pending.push({ node: child, deviceInst })
	}
	return { byUuid, byLogicalNodeAddress }
}

/** The two sides' indexes, read from the two trees a pass pairs. */
export function readTargetIndexes(params: {
	sourceTree: AnyTreeRecord
	instanceTree: AnyTreeRecord
}): TargetIndexes {
	return {
		source: readTargetIndex({ tree: params.sourceTree }),
		instance: readTargetIndex({ tree: params.instanceTree }),
	}
}

/**
 * The instance sibling a source reference with no uuid of its own pairs with: the one naming the same data, never the
 * one in the same position. The reference names its target (by the uuid it carries, else by the names it gives), the
 * target is brought to the instance by the leg's own pairing, and the candidate is the one whose target is that element
 * and whose path (`doName`, `daName`, `fc`, ...) is the same; else, among the candidates whose target is no other
 * element, the one giving the same names and path (as `matchReferenceByIdentity` does); several of that kind pair in
 * order (the candidates left free). None when no candidate names the same data.
 */
export function pairReferenceByTarget(
	params: PairReferenceByTargetParams,
): AnyTreeRecord | undefined {
	const { sourceChild, candidates, readers, matches } = params
	const source = readers.source(sourceChild)
	if (!source) return undefined
	const mapped = source.targetId === undefined ? undefined : matches.get(source.targetId)
	if (mapped) {
		const byTarget = candidates.find((candidate) => {
			const facts = readers.instance(candidate)
			return facts?.targetId === mapped && facts.path === source.path
		})
		if (byTarget) return byTarget
	}
	return candidates.find((candidate) => {
		const facts = readers.instance(candidate)
		if (!facts || facts.targetId !== undefined) return false
		return facts.names === source.names && facts.path === source.path
	})
}

/**
 * A reader of what the references of a tree name, each record read once: the element it names in the tree (by the uuid it
 * carries, else, for a logical node, by the names it gives), the names it gives, and what it names inside it. None for a
 * tag that names nothing.
 */
export function createReferenceReader(params: {
	targets: TargetIndex
}): (record: AnyTreeRecord) => ReferenceFacts | undefined {
	const held = new Map<string, ReferenceFacts | null>()
	return function readFacts(record) {
		const known = held.get(record.id)
		if (known !== undefined) return known ?? undefined
		const facts = readReferenceFacts({ record, targets: params.targets })
		held.set(record.id, facts ?? null)
		return facts
	}
}

function readReferenceFacts(params: {
	record: AnyTreeRecord
	targets: TargetIndex
}): ReferenceFacts | undefined {
	const { record, targets } = params
	const pairs = (TUPLE_REFERENCE_PAIRS as Record<string, readonly TupleReferencePair[]>)[
		record.tagName
	]
	const references = REFERENCE_UUIDS_BY_TAG.get(record.tagName)
	const index = pairs?.findIndex((pair) => tuplePairApplies({ record, pair })) ?? -1
	const pair = pairs?.[index]
	const reference = references?.[index]
	if (!pair || !reference) return undefined
	const uuid = readAttribute({ record, name: reference.uuid, defaults: 'none' })
	const byUuid = uuid ? targets.byUuid.get(uuid) : undefined
	const target = byUuid ?? logicalNodeNamedBy({ record, pair, reference, targets })
	const referenceAttributes = REFERENCE_ATTRIBUTES_BY_TAG.get(record.tagName) ?? new Set<string>()
	const names = reference.names.map(
		(name) => readAttribute({ record, name, defaults: 'none' }) ?? '',
	)
	if (TEXT_NAMED_REFERRER_TAGS.has(record.tagName)) names.push(record.value.trim())
	const path = Object.entries(readAttributes({ record, defaults: 'none' }))
		.filter(([name]) => !referenceAttributes.has(name) && !name.includes(':'))
		.sort(([first], [second]) => first.localeCompare(second))
	return {
		targetId: target?.id,
		names: JSON.stringify(names),
		path: JSON.stringify(path),
	}
}

/**
 * The logical node a reference names by its address, when it names one in the IED it sits in: the pair's tuple gives the
 * attributes holding the logical device, `prefix`, `lnClass` and `inst`. A reference naming its IED by an attribute may
 * name another IED: its logical node is not this tree's to find.
 */
function logicalNodeNamedBy(params: {
	record: AnyTreeRecord
	pair: TupleReferencePair
	reference: { target: readonly string[] }
	targets: TargetIndex
}): AnyTreeRecord | undefined {
	const { record, pair, reference, targets } = params
	if (!reference.target.some((tag) => LOGICAL_NODE_TAG_SET.has(tag))) return undefined
	if (typeof pair.tuple.ied !== 'object' || !('ancestor' in pair.tuple.ied)) return undefined
	const { lDevice, prefix, lnClass, lnInst } = pair.tuple
	return targets.byLogicalNodeAddress.get(
		addressOf(
			[lDevice, prefix, lnClass, lnInst].map((name) =>
				name === undefined ? undefined : readAttribute({ record, name, defaults: 'none' }),
			),
		),
	)
}

function addressOf(parts: readonly (string | undefined)[]): string {
	return JSON.stringify(parts.map((part) => part ?? ''))
}
