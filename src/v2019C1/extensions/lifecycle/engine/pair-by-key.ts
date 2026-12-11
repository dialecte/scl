import { instanceTagOf } from './instance-tag'
import { KEY_ALTERNATIVES_ON_LINEAGE_MISS, KEY_PAIRING_ROOT_TAGS } from './pair-by-key.constants'
import { pairReferenceByTarget, readTargetIndex } from './pair-by-target'

import { keyFieldsOf } from '@/v2019C1/extensions/identity/query/key-fields'
import { isSingletonChild } from '@/v2019C1/extensions/identity/query/singleton-child'
import { UUIDLESS_TUPLE_REFERRER_TAGS } from '@/v2019C1/extensions/reference/constants/reference-uuids.constants'
import { readAttribute } from '@/v2019C1/helpers'

import type { KeyCounterpart, KeyPassResult, PairByKeyParams } from './pair-by-key.types'
import type { TargetIndex } from './pair-by-target.types'
import type { AnyTreeRecord } from '@dialecte/core'

/**
 * In an IED, the elements whose lineage misses — the template holds no element of the uuid their lineage names, as
 * when an IED file without uuids is imported again and its elements get other uuids — paired by their key (`name`,
 * `inst`, `prefix` + `lnClass` + `inst`, ...; an input by its internal address and what it expects, else by its source
 * and service; several siblings of one key paired in order, `twins`; for a tag without key, only one the schema holds
 * once: an `LN0`) with an
 * instance element of
 * the same parent whose lineage names nothing the template holds (or none, when `systemElementsPair` lets an element the
 * system tool made pair). Read top-down from the walk's root pair,
 * before the walk, so a reference naming a paired element (a data set entry naming a logical node walked after it)
 * pairs through `redirectedSourceUuids`. Never the root, never outside an IED: elsewhere a uuid is the element's
 * identity for its life. Reads the trees as held, no query.
 */
export function pairByKeyOnLineageMiss(params: PairByKeyParams): KeyPassResult {
	const pinnedMatches = new Map<string, string>()
	const redirectedSourceUuids = new Map<string, string>()
	const keys = new Map<string, string>()
	const twins = new Set<string>()
	const displaced = new Map<string, string>()
	const matches = new Map<string, string>()
	const pairings = { pinnedMatches, redirectedSourceUuids, keys, twins, displaced, matches }
	if (!KEY_PAIRING_ROOT_TAGS.has(params.sourceTree.tagName)) return pairings

	const targets = params.pairsReferencesByTarget
		? {
				source: readTargetIndex({ tree: params.sourceTree }),
				instance: readTargetIndex({ tree: params.instanceTree }),
			}
		: undefined
	const pending: [AnyTreeRecord, AnyTreeRecord][] = [[params.sourceTree, params.instanceTree]]
	while (pending.length > 0) {
		const pair = pending.pop()
		if (!pair) break
		const [sourceNode, instanceNode] = pair
		const taken = new Set<string>()
		for (const sourceChild of sourceNode.tree) {
			const counterpart = counterpartOf({
				...params,
				sourceNode,
				sourceChild,
				instanceNode,
				taken,
				targets,
				matches,
			})
			if (counterpart?.displaced) displaced.set(sourceChild.id, counterpart.displaced.id)
			if (!counterpart?.record) continue
			taken.add(counterpart.record.id)
			matches.set(sourceChild.id, counterpart.record.id)
			if (counterpart.key !== undefined) {
				pinnedMatches.set(sourceChild.id, counterpart.record.id)
				keys.set(sourceChild.id, counterpart.key)
				if (counterpart.amongTwins) twins.add(sourceChild.id)
				const sourceUuid = readAttribute({ record: sourceChild, name: 'uuid', defaults: 'none' })
				const instanceUuid = readAttribute({
					record: counterpart.record,
					name: 'uuid',
					defaults: 'none',
				})
				if (sourceUuid && instanceUuid) redirectedSourceUuids.set(instanceUuid, sourceUuid)
			}
			pending.push([sourceChild, counterpart.record])
		}
	}
	return pairings
}

/**
 * The instance element a source child lands on for the key pass: by lineage when it hits (no key), else by key among
 * the instance children its lineage leaves free; a uuid-less child by its key, else the next of its tag (the matcher's
 * rule), only to walk on below it.
 */
function counterpartOf(
	params: PairByKeyParams & {
		sourceNode: AnyTreeRecord
		sourceChild: AnyTreeRecord
		instanceNode: AnyTreeRecord
		taken: ReadonlySet<string>
		/** Where each side's references find their targets, when the leg pairs references by what they name. */
		targets: { source: TargetIndex; instance: TargetIndex } | undefined
		matches: ReadonlyMap<string, string>
	},
): KeyCounterpart | undefined {
	const { sourceChild, instanceNode, taken, index, sourceUuids, matchKey, systemElementsPair } =
		params
	const tagName = instanceTagOf(sourceChild.tagName)
	const sameTag = instanceNode.tree.filter(
		(child) => child.tagName === tagName && !taken.has(child.id),
	)
	const sourceUuid = readAttribute({ record: sourceChild, name: 'uuid', defaults: 'none' })
	if (!sourceUuid) {
		if (params.targets && UUIDLESS_TUPLE_REFERRER_TAGS.has(tagName)) {
			const record = pairReferenceByTarget({
				sourceChild,
				candidates: sameTag,
				sourceTargets: params.targets.source,
				instanceTargets: params.targets.instance,
				matches: params.matches,
			})
			return record && { record }
		}
		const fields = keyFieldsOf(tagName)
		const record =
			fields.length === 0
				? sameTag[0]
				: sameTag.find(
						(child) => keyOf({ record: child, fields }) === keyOf({ record: sourceChild, fields }),
					)
		return record && { record }
	}
	const hit = index.get(sourceUuid)
	if (hit) return hit.tagName === tagName ? { record: hit } : undefined
	// the lineage misses: an instance child whose lineage names nothing the template holds may be it, by its key; one
	// carrying no lineage is the system tool's own, never a template element's
	const free = sameTag.filter((child) => {
		const lineage = readAttribute({ record: child, name: matchKey, defaults: 'none' })
		if (!lineage) return systemElementsPair
		return !sourceUuids.has(lineage)
	})
	const fields = keyFieldsOnMiss({ tagName, record: sourceChild })
	if (fields.length === 0) {
		// a tag without key pairs only where the schema holds one of it (an LN0 in its device), the one there is
		if (!isSingletonChild({ parentTag: params.sourceNode.tagName, childTag: tagName }))
			return undefined
		return free.length === 1 ? { record: free[0], key: `only ${tagName}` } : undefined
	}
	const key = keyOf({ record: sourceChild, fields })
	const record = free.find((child) => keyOf({ record: child, fields }) === key)
	if (!record) {
		// an element the system tool made holds the key: the source element is added beside it
		const displaced = systemElementsPair
			? undefined
			: sameTag.find(
					(child) =>
						!readAttribute({ record: child, name: matchKey, defaults: 'none' }) &&
						keyOf({ record: child, fields }) === key,
				)
		return displaced ? { displaced } : undefined
	}
	// several siblings of that key, paired or not: paired in order, said so
	const twins = instanceNode.tree.filter(
		(child) => child.tagName === tagName && keyOf({ record: child, fields }) === key,
	)
	return twins.length > 1 ? { record, key, amongTwins: true } : { record, key }
}

/**
 * The fields a source element whose lineage misses is paired by: its tag's key (`keyFieldsOf`), else the first key of
 * its tag's alternatives whose first field it writes, else the last alternative (`KEY_ALTERNATIVES_ON_LINEAGE_MISS`).
 */
function keyFieldsOnMiss(params: { tagName: string; record: AnyTreeRecord }): readonly string[] {
	const { tagName, record } = params
	const fields = keyFieldsOf(tagName)
	const alternatives = KEY_ALTERNATIVES_ON_LINEAGE_MISS.get(tagName)
	if (fields.length > 0 || !alternatives) return fields
	const written = alternatives.find(
		([first]) =>
			first !== undefined && readAttribute({ record, name: first, defaults: 'none' }) !== '',
	)
	return written ?? alternatives.at(-1) ?? []
}

/** A record's key as one string: each key field `name=value`, an absent one empty. */
function keyOf(params: { record: AnyTreeRecord; fields: readonly string[] }): string {
	return params.fields
		.map(
			(field) =>
				`${field}=${readAttribute({ record: params.record, name: field, defaults: 'none' })}`,
		)
		.join('|')
}
