import { PROCESS_ROOT_TAG_SET } from '@/v2019C1/constants/element-tags.constants'
import { REF_ENTRIES_BY_TARGET } from '@/v2019C1/extensions/reference'

import type { RefEntry } from '@/v2019C1/extensions/reference/constants/types'

/** The tag of the element a terminal connects to. */
export const CONNECTIVITY_NODE_TAG = 'ConnectivityNode'

/** The references naming a connectivity node (a `Terminal`, a `NeutralPoint`), by referrer tag, from the registry. */
export const NODE_REFERRERS_BY_TAG: ReadonlyMap<string, RefEntry> = new Map(
	(REF_ENTRIES_BY_TARGET.get(CONNECTIVITY_NODE_TAG) ?? []).map((entry) => [
		entry.refTagName,
		entry,
	]),
)

/** The containers a terminal and the node it names belong to: the nearest process root above an element. */
export const TERMINAL_CONTAINER_TAGS: ReadonlySet<string> = PROCESS_ROOT_TAG_SET
