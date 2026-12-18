import {
	isProjectFileEntry,
	projectFileUuidReader,
} from '@/v2019C1/extensions/lifecycle/engine/project-file-entries'

import type {
	OtherProjectEntryIdsParams,
	PlanOtherProjectEntriesParams,
} from './plan-other-project-entries.types'
import type { Config } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'

/**
 * The records of a copied IED the copy leaves out because they name another project: the source's
 * `MinRequestedSCDFile` entries whose file is not the project the copy lands in, and a `MinRequestedSCDFiles` holder
 * left with none. The target project's own entry is the commit's to write, never the copy's. A target with no Header
 * uuid has no identity to tell another project by: nothing is left out. Reads the target's Header, then the IED's holder
 * and, when there is one, its entries; never the IED's subtree.
 */
export async function planOtherProjectEntries(
	query: Core.Query<Config>,
	params: PlanOtherProjectEntriesParams,
): Promise<ReadonlySet<string>> {
	const { sourceQuery, ref } = params
	const fileUuid = await projectFileUuidReader(query)()
	if (!fileUuid) return new Set()
	const holders = await sourceQuery.getChildren(ref, 'MinRequestedSCDFiles')
	if (holders.length === 0) return new Set()
	const entriesOfEach = await sourceQuery.getChildrenOfEach(holders, {
		tagName: 'MinRequestedSCDFile',
	})
	return otherProjectEntryIds({
		holders: holders.map((holder, index) => ({ holder, entries: entriesOfEach[index] ?? [] })),
		fileUuid,
	})
}

/** The ids of the entries not naming that file, and of the holders all of whose entries those are. Pure. */
export function otherProjectEntryIds(params: OtherProjectEntryIdsParams): ReadonlySet<string> {
	const { holders, fileUuid } = params
	const ids = new Set<string>()
	for (const { holder, entries } of holders) {
		const others = entries.filter((entry) => !isProjectFileEntry({ node: entry, fileUuid }))
		for (const { id } of others) ids.add(id)
		if (others.length > 0 && others.length === entries.length) ids.add(holder.id)
	}
	return ids
}
