import { LOGICAL_NODE_ADDRESS_ATTRIBUTES } from './pair-by-target.constants'

import { REFERENCE_UUIDS_BY_TAG } from '@/v2019C1/extensions/reference/constants/reference-uuids.constants'
import { readAttribute, readAttributes } from '@/v2019C1/helpers'

import type { PairByTargetParams, TargetIndex } from './pair-by-target.types'
import type { AnyTreeRecord } from '@dialecte/core'

/**
 * The tree's elements by `uuid`, and its logical nodes by the address a reference names them by (the `ldInst` of the
 * logical device above, `prefix`, `lnClass`, `inst`). Read from the tree as held, no query: the readers of a logical
 * node's address elsewhere (`readLogicalNodeKeys`, ...) read the store a level at a time, which the pairing, one walk over
 * trees held, must not.
 */
export function readTargetIndex(params: { tree: AnyTreeRecord }): TargetIndex {
	const byUuid = new Map<string, AnyTreeRecord>()
	const byLogicalNodeNames = new Map<string, AnyTreeRecord>()
	const pending: { node: AnyTreeRecord; ldInst: string }[] = [{ node: params.tree, ldInst: '' }]
	for (let entry = pending.pop(); entry; entry = pending.pop()) {
		const { node } = entry
		const uuid = readAttribute({ record: node, name: 'uuid', defaults: 'none' })
		if (uuid) byUuid.set(uuid, node)
		const ldInst =
			node.tagName === 'LDevice'
				? (readAttribute({ record: node, name: 'inst', defaults: 'none' }) ?? '')
				: entry.ldInst
		if (node.tagName === 'LN' || node.tagName === 'LN0') {
			byLogicalNodeNames.set(
				logicalNodeAddress({
					ldInst,
					prefix: readAttribute({ record: node, name: 'prefix', defaults: 'none' }),
					lnClass: readAttribute({ record: node, name: 'lnClass', defaults: 'none' }),
					lnInst: readAttribute({ record: node, name: 'inst', defaults: 'none' }),
				}),
				node,
			)
		}
		for (const child of node.tree) pending.push({ node: child, ldInst })
	}
	return { byUuid, byLogicalNodeNames }
}

/**
 * The instance sibling a source reference with no uuid of its own pairs with: the one naming the same data, never the
 * one in the same position. The reference names its target (by the uuid it carries, else by the names it gives), the
 * target is brought to the instance by the leg's own pairing, and the candidate is the one whose target is that
 * element and whose path (`doName`, `daName`, `fc`, ...) is the same; else the one giving the same names and path; several
 * of that kind pair in order (the candidates left free). None when no candidate names the same data.
 */
export function pairReferenceByTarget(params: PairByTargetParams): AnyTreeRecord | undefined {
	const { sourceChild, candidates, sourceTargets, instanceTargets, matches } = params
	const reference = REFERENCE_UUIDS_BY_TAG.get(sourceChild.tagName)?.[0]
	if (!reference) return undefined
	const path = dataPathOf({ record: sourceChild, reference })
	const sourceTarget = targetOf({ record: sourceChild, reference, targets: sourceTargets })
	const mapped = sourceTarget && matches.get(sourceTarget.id)
	if (mapped) {
		const byTarget = candidates.find(
			(candidate) =>
				targetOf({ record: candidate, reference, targets: instanceTargets })?.id === mapped &&
				dataPathOf({ record: candidate, reference }) === path,
		)
		if (byTarget) return byTarget
	}
	const names = namesOf({ record: sourceChild, reference })
	return candidates.find(
		(candidate) =>
			namesOf({ record: candidate, reference }) === names &&
			dataPathOf({ record: candidate, reference }) === path,
	)
}

/** The element a reference names in a tree: by the uuid it carries, else a logical node by the names it gives. */
function targetOf(params: {
	record: AnyTreeRecord
	reference: { uuid: string; target: readonly string[] }
	targets: TargetIndex
}): AnyTreeRecord | undefined {
	const { record, reference, targets } = params
	const uuid = readAttribute({ record, name: reference.uuid, defaults: 'none' })
	const byUuid = uuid ? targets.byUuid.get(uuid) : undefined
	if (byUuid) return byUuid
	if (!reference.target.includes('LN')) return undefined
	return targets.byLogicalNodeNames.get(
		logicalNodeAddress({
			ldInst: readAttribute({ record, name: 'ldInst', defaults: 'none' }),
			prefix: readAttribute({ record, name: 'prefix', defaults: 'none' }),
			lnClass: readAttribute({ record, name: 'lnClass', defaults: 'none' }),
			lnInst: readAttribute({ record, name: 'lnInst', defaults: 'none' }),
		}),
	)
}

/** The names a reference gives its target, as one string. */
function namesOf(params: {
	record: AnyTreeRecord
	reference: { names: readonly string[] }
}): string {
	const { record, reference } = params
	return JSON.stringify(
		reference.names.map((name) => readAttribute({ record, name, defaults: 'none' }) ?? ''),
	)
}

/** What a reference names inside its target: every attribute but its uuid and the names of its target, and its text. */
function dataPathOf(params: {
	record: AnyTreeRecord
	reference: { uuid: string; names: readonly string[] }
}): string {
	const { record, reference } = params
	const named = new Set([reference.uuid, ...reference.names])
	const attributes = Object.entries(readAttributes({ record, defaults: 'none' }))
		.filter(([name]) => !named.has(name))
		.sort(([first], [second]) => first.localeCompare(second))
	return JSON.stringify([attributes, record.value.trim()])
}

function logicalNodeAddress(params: {
	ldInst: string | undefined
	prefix: string | undefined
	lnClass: string | undefined
	lnInst: string | undefined
}): string {
	return JSON.stringify(LOGICAL_NODE_ADDRESS_ATTRIBUTES.map((name) => params[name] ?? ''))
}
