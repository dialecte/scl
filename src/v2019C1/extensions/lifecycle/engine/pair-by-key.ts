import { instanceTagOf } from './instance-tag'
import { KEY_ALTERNATIVES_ON_LINEAGE_MISS, KEY_PAIRING_ROOT_TAGS } from './pair-by-key.constants'
import { createReferenceReader, pairReferenceByTarget } from './pair-by-target'

import { keyFieldsOf } from '@/v2019C1/extensions/identity/query/key-fields'
import { isSingletonChild } from '@/v2019C1/extensions/identity/query/singleton-child'
import { UUIDLESS_TUPLE_REFERRER_TAGS } from '@/v2019C1/extensions/reference/constants/reference-uuids.constants'
import { readAttribute } from '@/v2019C1/helpers'

import type {
	KeyCounterpart,
	KeyPassResult,
	NameMatchOffer,
	NameMatchParams,
	PairByKeyParams,
} from './pair-by-key.types'
import type { ReferenceReader } from './pair-by-target.types'
import type { AnyTrackedRecord, AnyTreeRecord } from '@dialecte/core'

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
 *
 * The name mode (`nameMatch`, outside an IED): under an application, a function or a substation a newer template
 * updates, a source child the walk finds no counterpart for by lineage is paired with the project's child of the same
 * tag and name that holds no lineage, once. Several qualify: no default, nothing paired until the consumer chose.
 */
export function pairByKeyOnLineageMiss(params: PairByKeyParams): KeyPassResult {
	const pinnedMatches = new Map<string, string>()
	const redirectedSourceUuids = new Map<string, string>()
	const keys = new Map<string, string>()
	const twins = new Set<string>()
	const displaced = new Map<string, string>()
	const matches = new Map<string, string>()
	const nameMatches = new Map<string, NameMatchOffer>()
	const pairings = {
		pinnedMatches,
		redirectedSourceUuids,
		keys,
		twins,
		displaced,
		matches,
		nameMatches,
	}
	const inIed = KEY_PAIRING_ROOT_TAGS.has(params.sourceTree.tagName)
	// outside an IED, the pass only pairs by name, and walks the pairs of the lineage to reach what is added below them
	const nameMatch = inIed ? undefined : params.nameMatch
	if (!inIed && !nameMatch) return pairings

	const { targetIndexes } = params
	const readers = targetIndexes && {
		source: createReferenceReader({ targets: targetIndexes.source }),
		instance: createReferenceReader({ targets: targetIndexes.instance }),
	}
	// the instance children paired so far, by the id of their parent
	const takenById = new Map<string, Set<string>>()
	function takenOf(instanceNode: AnyTreeRecord): Set<string> {
		const held = takenById.get(instanceNode.id) ?? new Set<string>()
		takenById.set(instanceNode.id, held)
		return held
	}
	// the parents holding references that pair by what they name, read once the walk has paired every other element: a
	// reference may name a logical node of a device or an access point the walk reaches after its own
	const deferred: ParentPair[] = []
	const pending: [AnyTreeRecord, AnyTreeRecord][] = [[params.sourceTree, params.instanceTree]]

	function pairChildren(parent: ParentPair, referencesOnly: boolean): void {
		for (const sourceChild of parent.sourceNode.tree) {
			if (
				pairsByTarget({ record: sourceChild, enabled: targetIndexes !== undefined }) !==
				referencesOnly
			)
				continue
			const counterpart = counterpartOf({
				...params,
				...parent,
				taken: takenOf(parent.instanceNode),
				sourceChild,
				readers,
				matches,
				nameMatch,
			})
			if (counterpart?.displaced) displaced.set(sourceChild.id, counterpart.displaced.id)
			if (counterpart?.nameOffer) nameMatches.set(sourceChild.id, counterpart.nameOffer)
			if (!counterpart?.record) continue
			takenOf(parent.instanceNode).add(counterpart.record.id)
			// by name, only what is paired by name is recorded: the rest is walked to reach what is added below it
			if (nameMatch && !counterpart.nameOffer) {
				pending.push([sourceChild, counterpart.record])
				continue
			}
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

	function walk(): void {
		for (let pair = pending.pop(); pair; pair = pending.pop()) {
			const [sourceNode, instanceNode] = pair
			const parent = { sourceNode, instanceNode }
			pairChildren(parent, false)
			if (
				sourceNode.tree.some((child) =>
					pairsByTarget({ record: child, enabled: targetIndexes !== undefined }),
				)
			)
				deferred.push(parent)
		}
	}

	walk()
	for (const parent of deferred) {
		pairChildren(parent, true)
		walk()
	}
	return pairings
}

/** The two sides of a pair of elements the walk reads the children of. */
type ParentPair = {
	sourceNode: AnyTreeRecord
	instanceNode: AnyTreeRecord
}

/** Whether an element is a reference with no uuid of its own, paired by what it names when the leg lets it. */
function pairsByTarget(params: { record: AnyTreeRecord; enabled: boolean }): boolean {
	return params.enabled && UUIDLESS_TUPLE_REFERRER_TAGS.has(instanceTagOf(params.record.tagName))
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
		matches: ReadonlyMap<string, string>
		readers: { source: ReferenceReader; instance: ReferenceReader } | undefined
		nameMatch: NameMatchParams | undefined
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
		if (params.readers && pairsByTarget({ record: sourceChild, enabled: true })) {
			const record = pairReferenceByTarget({
				sourceChild,
				candidates: sameTag,
				readers: params.readers,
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
	if (params.nameMatch) {
		return nameCounterpartOf({
			sourceChild,
			tagName,
			candidates: sameTag,
			nameMatch: params.nameMatch,
		})
	}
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
 * The name mode: the project's child of the source child's tag and name that holds no lineage (neither `templateUuid`
 * nor `originUuid`), among the instance children left free. One: the default pairing; several: none, left to the consumer;
 * the consumer's choice, an element of the project or a creation, wins.
 */
function nameCounterpartOf(params: {
	sourceChild: AnyTreeRecord
	tagName: string
	candidates: readonly AnyTreeRecord[]
	nameMatch: NameMatchParams
}): KeyCounterpart | undefined {
	const { sourceChild, tagName, nameMatch } = params
	const name = readAttribute({ record: sourceChild, name: 'name', defaults: 'none' })
	const offer = offerByName({
		sourceId: sourceChild.id,
		name,
		tagName,
		candidates: params.candidates,
		nameMatch,
	})
	if (!offer) return undefined
	const paired = offer.paired && params.candidates.find((child) => child.id === offer.paired?.id)
	if (offer.declined) return { nameOffer: offer }
	return { record: paired, key: `name=${name}`, nameOffer: offer }
}

/**
 * What the name mode offers for a source element of a tag and a name: the project's elements of that tag and name among
 * `candidates` that hold no lineage (neither `templateUuid` nor `originUuid`). One: the default pairing; several: none,
 * left to the consumer; the consumer's choice, an element of the project or a creation, wins. None, or a tag the mode
 * does not pair: no offer.
 */
export function offerByName(params: {
	sourceId: string
	name: string
	tagName: string
	candidates: readonly AnyTrackedRecord[]
	nameMatch: NameMatchParams
}): NameMatchOffer | undefined {
	const { sourceId, name, tagName, nameMatch } = params
	if (!nameMatch.tags.has(tagName) || !name) return undefined
	const candidates = params.candidates.filter(
		(child) =>
			readAttribute({ record: child, name: 'name', defaults: 'none' }) === name &&
			!readAttribute({ record: child, name: 'templateUuid', defaults: 'none' }) &&
			!readAttribute({ record: child, name: 'originUuid', defaults: 'none' }),
	)
	if (candidates.length === 0) return undefined
	const offer = { sourceId, tagName, placedForId: nameMatch.placedForId, candidates }
	const decision = nameMatch.decisions.get(`${nameMatch.placedForId}::${sourceId}`)
	if (decision && 'create' in decision) return { ...offer, declined: true, ambiguous: false }
	const chosen =
		decision && 'existing' in decision
			? candidates.find((candidate) => candidate.id === decision.existing.id)
			: undefined
	const paired = chosen ?? (candidates.length === 1 ? candidates[0] : undefined)
	return { ...offer, declined: false, paired, ambiguous: paired === undefined }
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
