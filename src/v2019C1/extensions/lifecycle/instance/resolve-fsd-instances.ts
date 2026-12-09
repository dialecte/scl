import { PLACED_FUNCTION_TAGS, placedFunctionTag } from '../layers/function'
import { findByOwnUuid, findInstancesUnder } from './find-instance'
import { isInScope } from './resolve-template-scope'

import { readAttribute } from '@/v2019C1/helpers'

import type { InstanceReader } from './instance.types'
import type {
	FsdInstances,
	ReadTreesParams,
	ResolveFsdInstancesParams,
} from './resolve-fsd-instances.types'
import type { AnyTrackedRecord, AnyTreeRecord } from '@dialecte/core'

/**
 * The instances of a function an update and its report reach, read once for both:
 *  - no target (scope `whole`): the instances under the anchor;
 *  - a container target (`within`): the instances of the template in the scope, wherever the anchor is (it only says where
 *    a first placement lands), read by tag, never by the tree of the container;
 *  - a function or subfunction target (`instance`): the one instance the climb found, under its own parent.
 * Without a match, an element of the project carrying the function's own uuid is the instance of a scenario that keeps
 * uuids. A scoped target with none of these is a `miss`.
 */
export async function resolveFsdInstances(
	reader: InstanceReader,
	params: ResolveFsdInstancesParams,
): Promise<FsdInstances> {
	const { scope, policy, sourceUuid } = params
	// a new instance is placed whatever the project holds: no existing one is matched
	if (!policy.matchesInstances) return { kind: 'first-placement' }

	const matched = await findMatched(reader, params)
	if (matched.length > 0) return { kind: 'matched', instances: matched }

	// placed keeping the file's uuids: an element of the project already carrying the function's uuid is its instance,
	// wherever it sits: a uuid names one element of a file, a second is never placed beside it
	if (policy.placementIdentity === 'keep') {
		const owned = await findByOwnUuid(reader, { tagNames: PLACED_FUNCTION_TAGS, uuid: sourceUuid })
		if (owned.length > 0) return { kind: 'kept', elements: owned }
	}
	if (scope.kind === 'whole') return { kind: 'first-placement' }
	return { kind: 'miss', reason: scope.kind === 'instance' ? 'not-an-instance' : 'no-instance' }
}

/** The instances of the template the scope reaches. */
async function findMatched(
	reader: InstanceReader,
	params: ResolveFsdInstancesParams,
): Promise<AnyTreeRecord[]> {
	const { scope, scopeCache, anchor, sourceUuid, matchKey } = params
	switch (scope.kind) {
		case 'whole':
			return findInstancesUnder(reader, {
				targetParent: anchor,
				tagName: placedFunctionTag(anchor),
				sourceUuid,
				matchKey,
			})
		case 'within': {
			if (!sourceUuid) return []
			const reached: AnyTrackedRecord[] = []
			for (const record of await reader.any.getRecordsByTagName(placedFunctionTag(anchor))) {
				if (readAttribute({ record, name: matchKey, defaults: 'none' }) !== sourceUuid) continue
				const inScope = await isInScope(reader, { scope, record, cache: scopeCache })
				if (inScope) reached.push(record)
			}
			return readTrees(reader, { refs: reached })
		}
		case 'instance': {
			// the root is read once, with its own tag: a function or a subfunction
			const [tree] = await readTrees(reader, { refs: [scope.root] })
			if (!tree || !sourceUuid) return []
			return readAttribute({ record: tree, name: matchKey, defaults: 'none' }) === sourceUuid
				? [tree]
				: []
		}
	}
}

/** The trees of some records, in their order. */
async function readTrees(
	reader: InstanceReader,
	params: ReadTreesParams,
): Promise<AnyTreeRecord[]> {
	// dialecte-allow query-in-loop: debt, no batched getTree for many records (`getTreeOfEach(refs)`); one read per matched instance, a handful
	const trees = await Promise.all(params.refs.map((ref) => reader.any.getTree(ref)))
	return trees.filter((tree): tree is AnyTreeRecord => tree !== undefined)
}
