import {
	holdersAtRename,
	holdersInTransaction,
	recordsInTransaction,
	renameWindow,
} from './name-holders-in-transaction'
import { IED_NAMING } from './rename-by-name.constants'

import { toRawRecord } from '@dialecte/core/helpers'

import { IED_TAG } from '@/v2019C1/constants/element-tags.constants'

import type {
	ByNameReferrer,
	NotFollowedReason,
	RenameByName,
	RenamedChain,
	RenameVerdict,
} from './rename-by-name.types'
import type { Scl, Config } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'
import type { AnyRawRecord } from '@dialecte/core'

/**
 * Whether the names can tell a renamed element from another element of its scope, and the IED holding it from another
 * IED. One rule for every kind: a name is shared when another element of its scope holds the old value at the rename or
 * held it earlier in the transaction, or holds the new value at the rename. Each hook judges a reference by the value
 * it holds: a reference on the old value may have been written for the other holder, and one written the new value
 * while another holds it could no longer be told from a reference naming that one. A name held only before or after
 * the rename (a swap through a temporary name) makes nothing undecidable.
 *
 * (a) The IED link, for every kind but the IED's: another IED holds the chain's IED name at the rename or held it
 * earlier (`iedLink`). It judges only the references naming their IED; a kind all of whose referrers name it stops
 * there. (b) The renamed link, among the elements of the scope the definition's key gives (`renamed`).
 *
 * "Earlier" is the whole log in the hook, the log before the rename's update in the preview (`rename.at`); "at
 * the rename" is the state now in the hook, the state at that update in the preview (`holdersAtRename`).
 * Reads what `chain` does not hold already: the IEDs holding the IED name (one lookup), the scope's holders (one lookup,
 * filtered by the holder's children when the selector is deeper than one step, a deleted chain climbed once).
 */
export async function readVerdict(
	query: Core.Query<Config>,
	params: {
		rename: RenameByName
		chain: RenamedChain
		transaction: readonly Scl.Operation[]
	},
): Promise<RenameVerdict> {
	const { rename, chain, transaction } = params
	const iedLink = rename.kind.kind === 'ied' ? undefined : await readIedLink(query, params)
	if (iedLink && rename.referrers.every((referrer) => alwaysNamesItsIed({ referrer }))) {
		return { iedLink }
	}
	const window = renameWindow({ operations: transaction, at: rename.at })
	const holders =
		chain.holders ??
		(await readByValue(query, {
			tagName: rename.renamed.tagName,
			attribute: rename.attribute,
			values: [rename.oldValue, rename.newValue],
		}))
	const others = heldByAnother({
		window,
		current: holders,
		tagName: rename.renamed.tagName,
		attribute: rename.attribute,
		selfId: rename.renamed.id,
		oldValue: rename.oldValue,
		newValue: rename.newValue,
	})
	const shared =
		others.length > 0 && (await isAnyInScope(query, { rename, chain, others, transaction }))
	const renamed: NotFollowedReason | undefined = shared ? rename.kind.sharedReason : undefined
	return { ...(iedLink ? { iedLink } : {}), ...(renamed ? { renamed } : {}) }
}

/** `ied-name-shared` when another IED holds the chain's IED name at the rename or held it earlier. */
async function readIedLink(
	query: Core.Query<Config>,
	params: {
		rename: RenameByName
		chain: RenamedChain
		transaction: readonly Scl.Operation[]
	},
): Promise<NotFollowedReason | undefined> {
	const { rename, chain, transaction } = params
	const { ied, iedName } = chain
	if (!ied || !iedName) return undefined
	const current =
		chain.iedsNamed ??
		(await readByValue(query, {
			tagName: IED_TAG,
			attribute: IED_NAMING.attribute,
			values: [iedName],
		}))
	const others = heldByAnother({
		window: renameWindow({ operations: transaction, at: rename.at }),
		current,
		tagName: IED_TAG,
		attribute: IED_NAMING.attribute,
		selfId: ied.id,
		oldValue: iedName,
	})
	return others.length > 0 ? IED_NAMING.kind.sharedReason : undefined
}

/**
 * The other records holding the old value at the rename or earlier, or the new value at the rename (in no scope yet):
 * the rename's window of the log read on `current`, the state now.
 */
function heldByAnother(params: {
	window: { before: readonly Scl.Operation[]; after: readonly Scl.Operation[] }
	current: readonly AnyRawRecord[]
	tagName: string
	attribute: string
	selfId: string
	oldValue: string
	newValue?: string
}): AnyRawRecord[] {
	const { window, current, tagName, attribute, selfId, oldValue } = params
	const names = params.newValue === undefined ? [oldValue] : [oldValue, params.newValue]
	const atRename = holdersAtRename({ after: window.after, tagName, attribute, names, current })
	const earlier = holdersInTransaction({
		operations: window.before,
		tagName,
		attribute,
		names: [oldValue],
	})
	const others = new Map<string, AnyRawRecord>()
	for (const record of [...atRename, ...earlier]) {
		if (record.id !== selfId) others.set(record.id, record)
	}
	return [...others.values()]
}

/**
 * Whether one of the records is in the renamed element's scope: anywhere for the document's root; a child of the holder
 * for a one-step selector; under the holder's elements of the selector but its last step (an IED's servers, read from
 * its access points) for a deeper one, a record the transaction holds climbed through the log, and from its first
 * record the log does not hold up the stored document (the chain of a deleted element).
 */
async function isAnyInScope(
	query: Core.Query<Config>,
	params: {
		rename: RenameByName
		chain: RenamedChain
		others: readonly AnyRawRecord[]
		transaction: readonly Scl.Operation[]
	},
): Promise<boolean> {
	const { rename, chain, others, transaction } = params
	const { holder } = chain
	const { selector } = rename.scope
	if (!holder) return true
	if (selector.length === 1) return others.some((record) => record.parent?.id === holder.id)
	const parents = await readSelectorParents(query, { holder, selector })
	if (others.some((record) => record.parent !== null && parents.has(record.parent.id))) return true
	const logged = recordsInTransaction({ operations: transaction })
	const stored: AnyRawRecord['parent'][] = []
	for (const record of others) {
		if (!logged.has(record.id)) continue
		const top = topOfLoggedChain({ record, logged, holderTag: holder.tagName })
		if (top.id === holder.id) return true
		if (top.tagName !== holder.tagName && top.parent) stored.push(top.parent)
	}
	if (stored.some((parent) => parent?.id === holder.id)) return true
	const ancestries = await query.any.findAncestorsOfEach(
		stored.flatMap((parent) => (parent ? [parent] : [])),
	)
	return ancestries.some((ancestors) => ancestors.some((ancestor) => ancestor.id === holder.id))
}

/**
 * The ids of the elements a deeper selector's last step sits in, under the holder: the holder's children of the first
 * step read once, then each step but the last taken from the children of the step before.
 */
async function readSelectorParents(
	query: Core.Query<Config>,
	params: { holder: AnyRawRecord; selector: readonly Scl.ElementsOf[] },
): Promise<Set<string>> {
	const { holder, selector } = params
	const [first, ...rest] = selector.slice(0, -1)
	let parents = holder.children.filter((child) => child.tagName === first)
	for (const step of rest) {
		// dialecte-allow query-in-loop: one read per level of the selector, every element of the level at once
		const records = await query.any.getRecords(parents)
		parents = records.flatMap((record) =>
			(record?.children ?? []).filter((child) => child.tagName === step),
		)
	}
	return new Set(parents.map((parent) => parent.id))
}

/** The highest record reached from `record` going up through the transaction's own records, up to the holder's tag. */
function topOfLoggedChain(params: {
	record: AnyRawRecord
	logged: ReadonlyMap<string, AnyRawRecord>
	holderTag: string
}): AnyRawRecord {
	const { logged, holderTag } = params
	let current = params.record
	while (current.tagName !== holderTag && current.parent) {
		const parent = logged.get(current.parent.id)
		if (!parent) break
		current = parent
	}
	return current
}

/** Whether every record of a referrer names its IED (no position places it): the IED link judges them all. */
function alwaysNamesItsIed(params: { referrer: ByNameReferrer }): boolean {
	const { referrer } = params
	return !('ancestor' in referrer.iedRole) && !referrer.relative
}

/**
 * The records of a tag holding one of the values in an attribute, the state now: the one lookup of the by-name follower
 * (the attribute is a registry or definition string).
 */
export async function readByValue(
	query: Core.Query<Config>,
	params: { tagName: Scl.ElementsOf; attribute: string; values: readonly string[] },
): Promise<Scl.RawRecord<Scl.ElementsOf>[]> {
	const { tagName, attribute, values } = params
	const found = await query.findByAttributes({
		tagName,
		attributes: { [attribute]: values.length === 1 ? values[0] : [...values] } as never, // the registry names the attribute
	})
	return found.map((record) => toRawRecord(record))
}
