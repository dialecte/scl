import { ERROR_CATALOG, throwDialecteError } from '@dialecte/core'

import type { MoveParams, MoveRefusal } from './move.types'
import type { Config } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'

/**
 * The refusal of a move under the element itself or one of its descendants (`MOVE_INTO_OWN_SUBTREE`), none otherwise.
 * Core refuses a parent it does not admit before it looks at the subtree, so this is judged when core refused the
 * parent: a move into the own subtree keeps its own key.
 */
export async function findOwnSubtreeRefusal(
	tx: Core.Transaction<Config>,
	params: MoveParams,
): Promise<MoveRefusal | undefined> {
	const { ref, parent } = params
	const ancestors = await tx.findAncestors(parent)
	const isOwnSubtree = parent.id === ref.id || ancestors.some((ancestor) => ancestor.id === ref.id)
	if (!isOwnSubtree) return undefined
	return {
		key: 'MOVE_INTO_OWN_SUBTREE',
		code: ERROR_CATALOG.MOVE_INTO_OWN_SUBTREE.code,
		meta: { ref: { tagName: ref.tagName, id: ref.id } },
		detail: `Cannot move ${ref.tagName} under itself or one of its descendants (${parent.tagName} ${parent.id})`,
	}
}

/** Refuse (throw) a move into the element's own subtree, as {@link findOwnSubtreeRefusal} tells. */
export async function assertNotIntoOwnSubtree(
	tx: Core.Transaction<Config>,
	params: MoveParams,
): Promise<void> {
	const refusal = await findOwnSubtreeRefusal(tx, params)
	if (!refusal) return
	return throwDialecteError('MOVE_INTO_OWN_SUBTREE', {
		ref: { tagName: params.ref.tagName, id: params.ref.id },
		detail: refusal.detail,
	})
}
