import { REFERENCE_TAG_NAMES, UUID_REFERENCE_PAIRS } from '@/v2019C1/constants/reference-pairs'
import {
	readRepeatedLNodeIds,
	referenceIdentity,
} from '@/v2019C1/extensions/lifecycle/engine/reference-match'
import { readTargetLineages } from '@/v2019C1/extensions/lifecycle/engine/target-lineages'

import type {
	InstanceSatellitePair,
	PairingStep,
	Qualifies,
	InstanceSatellitePairing,
	MappingReader,
	PairInstanceSatellitesParams,
	SourceSatellite,
	StoredRef,
} from './mapping.types'
import type { ReferenceIdentitySide } from '@/v2019C1/extensions/lifecycle/engine/reference-match.types'
import type { TargetLineage } from '@/v2019C1/extensions/lifecycle/engine/target-lineages.types'
import type { AnyTreeRecord } from '@dialecte/core'

/**
 * Recognise, for one instance, the project element it already holds for each source satellite — the
 * mapping an earlier placement made. Nothing in the file records it, so it is read from what that
 * placement wrote, strongest evidence first:
 *  1. the project element carries the source element's lineage (it was created from it);
 *  2. it holds a reference to the element that stands, in the project, for one the source element
 *     refers to (the references the mapping contributed to it);
 *  3. it carries the same key (its name);
 *  4. it is the only one left, for the only source element left.
 * Steps 3 and 4 are read for shared elements only: an element each instance holds its own of (no
 * mapping policy) is the instance's by what it was made from or by what the instance gave it, never by
 * its name. Each step pairs a source element with a project element only when neither has another
 * possibility at that step. A source element left unpaired is new to the instance — or, when
 * elements of the instance are left too, undecided: nothing tells which one stands for it (read for a
 * shared element only: one the instance holds its own of, left unpaired, is new to it).
 */
export async function pairInstanceSatellites(
	reader: MappingReader,
	params: PairInstanceSatellitesParams,
): Promise<InstanceSatellitePairing> {
	const { sourceQuery, sourceSatellites, instanceSatelliteRefs, matchKey } = params

	const pairs = new Map<string, InstanceSatellitePair>()
	const pairedInstanceIds = new Set<string>()
	// each project element's subtree read once, when a step compares its references: and what they name brought back to the
	// source, for the elements read at that step in one read
	const instanceTrees = new Map<string, AnyTreeRecord>()
	const readInstanceTrees = new Set<string>()
	const targetLineages = new Map<string, readonly TargetLineage[]>()
	// the variables repeating their own logical node: the project's judged as its elements are read, a source's when read
	const repeatedInInstances = new Set<string>()
	async function readTreesOf(refs: readonly StoredRef[]): Promise<void> {
		const unread = refs.filter((ref) => !readInstanceTrees.has(ref.id))
		if (unread.length === 0) return
		for (const ref of unread) readInstanceTrees.add(ref.id)
		const trees = await readSatelliteTrees({ reader, refs: unread })
		for (const [id, tree] of trees) instanceTrees.set(id, tree)
		const lineages = await readTargetLineages(reader, {
			nodes: [...trees.values()],
			matchKey,
			referrerTags: REFERENCE_TAG_NAMES,
		})
		for (const [uuid, carriers] of lineages) targetLineages.set(uuid, carriers)
		for (const id of await readRepeatedLNodeIds(reader, { nodes: [...trees.values()] }))
			repeatedInInstances.add(id)
	}

	// an attribute of an element, read once however many it is compared with
	const instanceAttributes = new Map<string, Promise<string | undefined>>()
	const sourceAttributes =
		params.sourceReads?.attributes ?? new Map<string, Promise<string | undefined>>()
	function readOnce(params: {
		side: 'source' | 'instance'
		ref: StoredRef
		name: string
	}): Promise<string | undefined> {
		const { side, ref, name } = params
		const memoKey = `${ref.id}/${name}`
		const attributes = side === 'source' ? sourceAttributes : instanceAttributes
		let value = attributes.get(memoKey)
		if (!value) {
			const query = side === 'source' ? sourceQuery : reader
			value = query.any.getAttribute(ref, { name }) as Promise<string | undefined>
			attributes.set(memoKey, value)
		}
		return value
	}

	async function carriesLineage({
		source,
		instanceRef,
	}: Parameters<Qualifies>[0]): Promise<boolean> {
		const sourceUuid = await readOnce({ side: 'source', ref: source.ref, name: 'uuid' })
		if (!sourceUuid) return false
		const lineage = await readOnce({ side: 'instance', ref: instanceRef, name: matchKey })
		return lineage === sourceUuid
	}

	// what the references of each element name, read once per element however many it is compared with
	const sourceIdentitiesBySource =
		params.sourceReads?.identities ?? new Map<string, Promise<ReadonlySet<string>>>()
	const instanceIdentitiesByInstance = new Map<string, Promise<ReadonlySet<string>>>()

	function readSourceIdentities(source: SourceSatellite): Promise<ReadonlySet<string>> {
		let identities = sourceIdentitiesBySource.get(source.ref.id)
		if (!identities) {
			identities = (async function read() {
				const sourceTree = await sourceQuery.any.getTree(source.ref)
				const found = new Set<string>()
				if (!sourceTree) return found
				const repeatedLNodeIds = await readRepeatedLNodeIds(sourceQuery, { nodes: [sourceTree] })
				await collectReferenceIdentities(sourceQuery, {
					node: sourceTree,
					side: { side: 'source', repeatedLNodeIds },
					identities: found,
				})
				return found
			})()
			sourceIdentitiesBySource.set(source.ref.id, identities)
		}
		return identities
	}

	function readInstanceIdentities(instanceRef: StoredRef): Promise<ReadonlySet<string>> {
		let identities = instanceIdentitiesByInstance.get(instanceRef.id)
		if (!identities) {
			identities = (async function read() {
				const instanceTree = instanceTrees.get(instanceRef.id)
				const found = new Set<string>()
				if (instanceTree)
					await collectReferenceIdentities(reader, {
						node: instanceTree,
						side: {
							side: 'instance',
							matchKey,
							targetLineages,
							repeatedLNodeIds: repeatedInInstances,
						},
						identities: found,
					})
				return found
			})()
			instanceIdentitiesByInstance.set(instanceRef.id, identities)
		}
		return identities
	}

	async function sharesReferencedTarget({
		source,
		instanceRef,
	}: Parameters<Qualifies>[0]): Promise<boolean> {
		if (!instanceTrees.has(instanceRef.id)) return false
		const sourceIdentities = await readSourceIdentities(source)
		if (sourceIdentities.size === 0) return false
		const instanceIdentities = await readInstanceIdentities(instanceRef)
		return [...sourceIdentities].some((identity) => instanceIdentities.has(identity))
	}

	async function sharesKey({ source, instanceRef }: Parameters<Qualifies>[0]): Promise<boolean> {
		const key = source.policy?.key
		if (!key) return false
		const sourceKey = await readOnce({ side: 'source', ref: source.ref, name: key })
		if (!sourceKey) return false
		const instanceKey = await readOnce({ side: 'instance', ref: instanceRef, name: key })
		return instanceKey === sourceKey
	}

	async function isLeft(): Promise<boolean> {
		return true
	}

	const steps: PairingStep[] = [
		{ qualifies: carriesLineage, projectOwned: false, sharedOnly: false },
		{ qualifies: sharesReferencedTarget, projectOwned: true, sharedOnly: false, readsTrees: true },
		{ qualifies: sharesKey, projectOwned: true, sharedOnly: true },
		...(params.pairsTheOnlyLeft === false
			? []
			: [{ qualifies: isLeft, projectOwned: true, sharedOnly: true } as PairingStep]),
	]

	for (const { qualifies, projectOwned, sharedOnly, readsTrees } of steps) {
		const remainingSources = sourceSatellites.filter(
			(source) => !pairs.has(source.ref.id) && (!sharedOnly || source.policy !== undefined),
		)
		const remainingInstanceRefs = instanceSatelliteRefs.filter(
			(instanceRef) => !pairedInstanceIds.has(instanceRef.id),
		)

		// the subtrees of the elements still left, the first time a step compares their references
		if (readsTrees && remainingSources.length > 0) await readTreesOf(remainingInstanceRefs)

		// who qualifies for whom at this step
		const qualifying: { source: SourceSatellite; instanceRef: StoredRef }[] = []
		for (const source of remainingSources) {
			for (const instanceRef of remainingInstanceRefs) {
				if (instanceRef.tagName !== source.ref.tagName) continue
				if (await qualifies({ source, instanceRef })) qualifying.push({ source, instanceRef })
			}
		}

		// a pair is made only when neither side has another possibility
		for (const { source, instanceRef } of qualifying) {
			const sourceIsUnique =
				qualifying.filter((entry) => entry.source.ref.id === source.ref.id).length === 1
			const instanceIsUnique =
				qualifying.filter((entry) => entry.instanceRef.id === instanceRef.id).length === 1
			if (!sourceIsUnique || !instanceIsUnique) continue

			const existing = await reader.any.getRecord(instanceRef)
			if (!existing) continue
			pairs.set(source.ref.id, { existing, projectOwned })
			pairedInstanceIds.add(instanceRef.id)
		}
	}

	const undecidedSourceIds = new Set<string>()
	for (const source of sourceSatellites) {
		if (pairs.has(source.ref.id)) continue
		const instanceElementIsLeft = instanceSatelliteRefs.some(
			(instanceRef) =>
				instanceRef.tagName === source.ref.tagName && !pairedInstanceIds.has(instanceRef.id),
		)
		if (instanceElementIsLeft) undecidedSourceIds.add(source.ref.id)
	}

	return { pairs, undecidedSourceIds }
}

/** The subtree of each project element, by its id: those missing are left out. */
async function readSatelliteTrees(params: {
	reader: MappingReader
	refs: readonly StoredRef[]
}): Promise<ReadonlyMap<string, AnyTreeRecord>> {
	const { reader } = params
	const trees = new Map<string, AnyTreeRecord>()
	for (const ref of params.refs) {
		const tree = await reader.any.getTree(ref)
		if (tree) trees.set(ref.id, tree)
	}
	return trees
}

/** The identity of every reference in a subtree: what it points at, in template space. */
async function collectReferenceIdentities(
	reader: MappingReader,
	params: { node: AnyTreeRecord; side: ReferenceIdentitySide; identities: Set<string> },
): Promise<void> {
	const { node, side, identities } = params
	if (node.tagName in UUID_REFERENCE_PAIRS) {
		const identity = await referenceIdentity(reader, node, side)
		if (identity) identities.add(identity)
	}
	for (const child of node.tree) {
		await collectReferenceIdentities(reader, { node: child, side, identities })
	}
}
