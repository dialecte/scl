import { toRef } from '@dialecte/core/helpers'

import { readAttribute } from '@/v2019C1/helpers'

import type { ReadInstanceRedirectsParams } from './instance-redirects.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { RedirectMapping } from '@/v2019C1/extensions/reference/transaction/apply-uuid-remap.types'
import type * as Core from '@dialecte/core'
import type { AnyTreeRecord } from '@dialecte/core'

/**
 * What a template's elements stand for in an IED of the project updated from it: each element of the IED carrying a
 * source uuid as its lineage (under the scenario's key), or paired with a source element by the walk's key pass
 * (`keyPairings`), is where a reference of the template to that uuid lands — a connection of a template's access point
 * names the project's. One read of the IED's tree.
 */
export async function readInstanceRedirects(
	reader: Core.Query<Config> | Core.Transaction<Config>,
	params: ReadInstanceRedirectsParams,
): Promise<RedirectMapping[]> {
	const { matchKey, keyPairings } = params
	const tree = await reader.any.getTree(toRef(params.instance) as Scl.Ref<'IED'>)
	if (!tree) return []
	return treeNodes(tree).flatMap(function redirectsOf(node): RedirectMapping[] {
		const target = toRef(node) as Scl.Ref<Scl.ElementsOf>
		const lineage = readAttribute({ record: node, name: matchKey, defaults: 'none' })
		const uuid = readAttribute({
			record: node,
			name: 'uuid' satisfies Scl.AttributesOf<'IED'>,
			defaults: 'none',
		})
		const paired = uuid ? keyPairings?.redirectedSourceUuids.get(uuid) : undefined
		return [lineage, paired]
			.filter((sourceUuid): sourceUuid is string => Boolean(sourceUuid))
			.map((sourceUuid) => ({ sourceUuid, target }))
	})
}

/** A tree's nodes, the root first. */
export function treeNodes(node: AnyTreeRecord): AnyTreeRecord[] {
	return [node, ...node.tree.flatMap(treeNodes)]
}
