import { ERROR_CATALOG, throwDialecteError } from '@dialecte/core'

import { SCL_DIALECTE_CONFIG } from '@/v2019C1/config'

import type { MoveRefusal } from './move.types'
import type { Config, Scl } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'

/**
 * The refusal of a move under a parent the definition does not let the element sit under (`INVALID_PARENT_CHILD`), none
 * when it does. The definition decides, from the element's parents: a SubFunction goes under a Function or a
 * SubFunction, never under a Bay. Core's own check admits any child under a parent that takes elements of another
 * namespace (a Bay, among others), so it is judged here.
 * A transparent parent (a Private holds what the element holding it admits) is judged as the element holding it.
 */
export async function findMoveParentRefusal(
	tx: Core.Transaction<Config>,
	params: { ref: Scl.Ref<Scl.ElementsOf>; parent: Scl.Ref<Scl.ElementsOf> },
): Promise<MoveRefusal | undefined> {
	const { ref, parent } = params
	const holder = await readHolder(tx, { parent })
	const admitted: readonly string[] | undefined = SCL_DIALECTE_CONFIG.parents[ref.tagName]
	// an element the definition gives no parents (a private one) is judged by core alone
	if (!admitted || admitted.includes(holder.tagName)) return undefined
	return {
		key: 'INVALID_PARENT_CHILD',
		code: ERROR_CATALOG.INVALID_PARENT_CHILD.code,
		meta: { parent: parent.tagName, child: ref.tagName },
		detail:
			holder.tagName === parent.tagName
				? `a ${ref.tagName} cannot sit under a ${parent.tagName}`
				: `a ${ref.tagName} cannot sit under a ${parent.tagName}, which holds what a ${holder.tagName} admits`,
	}
}

/** Refuse (throw) a move under a parent the definition does not admit, as {@link findMoveParentRefusal} tells. */
export async function assertMoveParentAdmits(
	tx: Core.Transaction<Config>,
	params: { ref: Scl.Ref<Scl.ElementsOf>; parent: Scl.Ref<Scl.ElementsOf> },
): Promise<void> {
	const refusal = await findMoveParentRefusal(tx, params)
	if (!refusal) return
	return throwDialecteError('INVALID_PARENT_CHILD', {
		meta: { parent: params.parent.tagName, child: params.ref.tagName },
		detail: refusal.detail,
	})
}

/**
 * The refusal of a move under the element itself or one of its descendants (`MOVE_INTO_OWN_SUBTREE`), none otherwise.
 * Core refuses a parent it does not admit before it looks at the subtree, so this is judged when core refused the
 * parent: a move into the own subtree keeps its own key.
 */
export async function findOwnSubtreeRefusal(
	tx: Core.Transaction<Config>,
	params: { ref: Scl.Ref<Scl.ElementsOf>; parent: Scl.Ref<Scl.ElementsOf> },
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
	params: { ref: Scl.Ref<Scl.ElementsOf>; parent: Scl.Ref<Scl.ElementsOf> },
): Promise<void> {
	const refusal = await findOwnSubtreeRefusal(tx, params)
	if (!refusal) return
	return throwDialecteError('MOVE_INTO_OWN_SUBTREE', {
		ref: { tagName: params.ref.tagName, id: params.ref.id },
		detail: refusal.detail,
	})
}

/** The element a parent stands for: itself, or the nearest element holding it while it is transparent (a Private). */
async function readHolder(
	tx: Core.Transaction<Config>,
	params: { parent: Scl.Ref<Scl.ElementsOf> },
): Promise<{ tagName: string }> {
	const { parent } = params
	const transparent: readonly string[] = SCL_DIALECTE_CONFIG.transparentElements
	if (!transparent.includes(parent.tagName)) return parent
	const ancestors = await tx.findAncestors(parent)
	return ancestors.find((ancestor) => !transparent.includes(ancestor.tagName)) ?? parent
}
