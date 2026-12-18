import { judgeMovedName } from './move-name'
import { MOVE_ANCHOR_REFUSAL_KEYS, MOVE_LEVEL_REFUSAL_KEYS } from './move.constants'

import { toDialecteError } from '@dialecte/core'
import { toRef } from '@dialecte/core/helpers'

import { SCL_ERRORS } from '@/v2019C1/errors'
import { isOwnTransparentElement } from '@/v2019C1/helpers/transparent-elements'

import type { MovedFollower, MoveRefusal } from './move.types'
import type { FollowerMove } from './resolve-application-move.types'
import type { Config, Scl } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'

/** The refusal of a choice of the level a Function lands on (or of a level left to choose), any other error thrown again. */
export function levelRefusalOf(error: unknown): MoveRefusal {
	const refused = toDialecteError(error)
	const key = MOVE_LEVEL_REFUSAL_KEYS.find((levelKey) => levelKey === refused?.key)
	if (!refused || !key) throw error
	return {
		key,
		code: refused.code,
		meta: refused.meta,
		detail: refused.detail,
	}
}

/**
 * Stage the move of each Function that follows the Application, appended under where it lands: the first refusal of core,
 * as the refusal of the report, nothing more staged after it.
 */
export async function stageFollowers(
	tx: Core.Transaction<Config>,
	params: { followers: readonly FollowerMove[] },
): Promise<MoveRefusal | undefined> {
	for (const follower of params.followers) {
		const refused = await tx.any.move(follower.ref, { parent: follower.parent }).then(
			() => undefined,
			(error: unknown) => error,
		)
		if (refused === undefined) continue
		const error = toDialecteError(refused)
		const key = MOVE_ANCHOR_REFUSAL_KEYS.find((anchorKey) => anchorKey === error?.key)
		if (!error || !key) throw refused
		return {
			key,
			code: error.code,
			meta: { ...error.meta, follower: { tagName: follower.ref.tagName, id: follower.ref.id } },
			detail: error.detail,
		}
	}
	return undefined
}

/**
 * What the report tells of each Function that moved with the Application: where from and to, the records it carries
 * (a `Private` wrapper left out), the key it shares with a sibling at its landing.
 */
export async function describeFollowers(
	tx: Core.Transaction<Config>,
	params: {
		followers: readonly FollowerMove[]
		operations: ReadonlyArray<Scl.Operation>
	},
): Promise<{ moved: MovedFollower[]; collisions: MoveRefusal[] }> {
	const below = await tx.any.findDescendantsOfEach(params.followers.map(({ ref }) => ref))
	const moved: MovedFollower[] = []
	const collisions: MoveRefusal[] = []
	for (const [index, follower] of params.followers.entries()) {
		const operation = params.operations.find(
			(candidate) => candidate.status === 'updated' && candidate.newRecord.id === follower.ref.id,
		)
		if (operation?.status !== 'updated') continue
		const judged = await judgeMovedName(tx, { ref: follower.ref })
		moved.push({
			element: { tagName: follower.ref.tagName, id: follower.ref.id ?? '' },
			from: elementOf(toRef(operation.oldRecord.parent ?? follower.parent)),
			to: elementOf(toRef(operation.newRecord.parent ?? follower.parent)),
			subtreeSize:
				1 +
				Object.values(below[index] ?? {})
					.flat()
					.filter((record) => !isOwnTransparentElement({ record })).length,
			...(judged.keyTaken ? { keyTaken: judged.keyTaken } : {}),
		})
		if (judged.identityCollision) {
			const { constraint, fields, collidesWith } = judged.identityCollision
			collisions.push({
				key: 'IDENTITY_COLLISION',
				code: SCL_ERRORS.IDENTITY_COLLISION.code,
				meta: {
					constraint,
					fields,
					element: { tagName: follower.ref.tagName, id: follower.ref.id },
					collidesWith: { tagName: collidesWith.tagName, id: collidesWith.id },
				},
				detail: `<${follower.ref.tagName}> "${follower.ref.id}" shares with <${collidesWith.tagName}> "${collidesWith.id}" every field of ${constraint} (${fields.join(', ')}): none can be changed`,
			})
		}
	}
	return { moved, collisions }
}

function elementOf(ref: Scl.Ref<Scl.ElementsOf>): { tagName: string; id: string } {
	return { tagName: ref.tagName, id: ref.id ?? '' }
}
