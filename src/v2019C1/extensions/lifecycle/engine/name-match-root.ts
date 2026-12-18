import { nameMatchOf } from './name-match-of'
import { offerByName } from './pair-by-key'
import { restampLineage } from './reconcile'

import { placedFunctionTag } from '@/v2019C1/extensions/lifecycle/layers/function/placed-function-tag'

import type { NameMatching, NameMatchOffer } from './pair-by-key.types'
import type { Config, Scl } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'
import type { AnyRefOrRecord } from '@dialecte/core'

/**
 * What an update from a newer template offers for a function it gains: the project's own function of the same name under
 * the parent it lands on, holding no lineage, which the gained one may be matched with. The function is no child the walk
 * of its parent pairs (the frame leaves functions to their own pass), so the key pass cannot offer it: this is its
 * name mode for a root. Absent when no name matching applies, or the project holds none of that name.
 */
export async function offerRootByName(
	query: Core.Query<Config>,
	params: {
		sourceQuery: Core.Query<Config>
		rootRef: AnyRefOrRecord
		/** The project element the function lands under. */
		parent: Scl.Ref<Scl.ElementsOf>
		nameMatching: NameMatching | undefined
	},
): Promise<NameMatchOffer | undefined> {
	const { sourceQuery, rootRef, parent } = params
	const nameMatch = nameMatchOf(params.nameMatching)
	if (!nameMatch) return undefined
	const tagName = placedFunctionTag(parent)
	const { name } = await sourceQuery.getAttributes(rootRef as Scl.Ref<'FunctionTemplate'>)
	const siblings = await query.any.getChildren(parent, tagName)
	return offerByName({
		sourceId: rootRef.id ?? '',
		name: typeof name === 'string' ? name : '',
		tagName,
		candidates: siblings,
		nameMatch,
	})
}

/** Write the lineage of the template function onto the project's function it was matched with (its origin too). */
export async function stampNameMatchedRoot(
	tx: Core.Transaction<Config>,
	params: {
		sourceQuery: Core.Query<Config>
		rootRef: AnyRefOrRecord
		matched: AnyRefOrRecord
	},
): Promise<void> {
	const source = await params.sourceQuery.any.getRecord(params.rootRef as Scl.Ref<Scl.ElementsOf>)
	const matched = await tx.any.getRecord(params.matched as Scl.Ref<Scl.ElementsOf>)
	if (!source || !matched) return
	await restampLineage(tx, { sourceChild: source, matched, withOrigin: true })
}
