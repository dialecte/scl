import { COMPOSING_TAGS, NOTHING_FOLLOWS } from './resolve-application-move.constants'

import { toRef } from '@dialecte/core/helpers'

import { resolveCopyLanding } from '@/v2019C1/extensions/lifecycle/copy'
import { assertLevelChoicesFit } from '@/v2019C1/extensions/lifecycle/copy/assert-copy-fits'
import { findComposedFunctionRefs } from '@/v2019C1/extensions/lifecycle/instance'
import { applicationPrimaryRefs } from '@/v2019C1/extensions/lifecycle/layers/application'
import { isTopologyLevel, readAttribute } from '@/v2019C1/helpers'

import type {
	ApplicationMovePlan,
	FollowerMove,
	ResolveApplicationMoveParams,
} from './resolve-application-move.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { TopologyStructuralTag } from '@/v2019C1/constants'
import type * as Core from '@dialecte/core'

/**
 * What an element moved under a parent carries with it, read before anything is staged (report and apply read the
 * same): the Functions an Application composes, each landing as a copy lands it (`resolveCopyLanding`: the level its
 * source level mirrors under the parent), except a Function another Application composes too, which stays, and a
 * Function already where it lands. An element that holds no composing reference, or one moved under the parent it has
 * (a reorder), carries nothing. Under a Line or a Process, no level of the topology, every Function lands under the
 * parent itself.
 * @throws `OPTION_NOT_AVAILABLE`, `MAPPING_CHOICE_NOT_A_CANDIDATE` or `INVALID_PARENT_CHILD` for a choice of a level a copy
 * would refuse the same way (`assertLevelChoicesFit`), `MAPPING_UNDECIDED` when a level the Functions sit on lands
 * nowhere until the consumer chose. Read before the parent is judged: these can come before core's refusal of the parent.
 */
export async function resolveApplicationMove(
	tx: Core.Transaction<Config>,
	params: ResolveApplicationMoveParams,
): Promise<ApplicationMovePlan> {
	const { ref, parent, decisionMappings } = params
	if (!COMPOSING_TAGS.has(ref.tagName)) return NOTHING_FOLLOWS
	const record = await tx.getRecord(ref)
	if (!record || record.parent?.id === parent.id) return NOTHING_FOLLOWS
	const composed = await findComposedFunctionRefs(tx, ref as Scl.Ref<'Application'>)
	if (composed.length === 0) return NOTHING_FOLLOWS

	const staying = await findStaying(tx, { ref, composed })
	const stayingIds = new Set(staying.map((stays) => stays.element.id))
	const moving = composed.filter((functionRef) => !stayingIds.has(functionRef.id ?? ''))
	if (moving.length === 0) return { followers: [], staying }

	// a Line or a Process is no level of the topology: nothing to mirror, everything lands under it
	// the consumer's choice of a level is refused as a copy refuses it: one fit rule for both verbs
	if (isTopologyLevel(parent.tagName)) {
		await assertLevelChoicesFit({
			query: tx,
			sourceQuery: tx,
			primaryRefs: applicationPrimaryRefs({
				applicationRef: ref as Scl.Ref<'Application'>,
				functionRefs: composed,
			}),
			verb: 'asd',
			anchor: parent,
			mappings: decisionMappings,
			operation: 'move',
		})
	}
	const landing = isTopologyLevel(parent.tagName)
		? await resolveCopyLanding(tx, {
				sourceQuery: tx,
				applicationRef: ref as Scl.Ref<'Application'>,
				functionRefs: moving,
				anchor: parent as Scl.Ref<TopologyStructuralTag>,
				decisionMappings,
				operation: 'move',
			})
		: undefined
	const records = await tx.getRecords(moving)
	const followers: FollowerMove[] = []
	moving.forEach(function placeFollower(functionRef, index) {
		const landsUnder = landing?.functionLandings.get(functionRef.id ?? '') ?? parent
		if (records[index]?.parent?.id === landsUnder.id) return
		followers.push({ ref: functionRef, parent: landsUnder })
	})
	return { followers, staying }
}

/**
 * The Functions the element composes that another Application composes too (or one of whose SubFunctions it composes), with
 * those Applications: one read of the `FunctionRef`s of the document, each held by the nearest element holding the composing reference (the roles allocating
 * a Function are no composition).
 */
async function findStaying(
	tx: Core.Transaction<Config>,
	params: { ref: Scl.Ref<Scl.ElementsOf>; composed: readonly Scl.Ref<'Function'>[] },
): Promise<ApplicationMovePlan['staying']> {
	const { ref, composed } = params
	// the uuids that name a composed Function: its own and those of the SubFunctions below it, at any depth
	const functions = await tx.getRecords([...composed])
	const below = await tx.any.findDescendantsOfEach([...composed])
	const idByUuid = new Map<string, string>()
	functions.forEach(function indexFunction(record, index) {
		if (!record) return
		const subFunctions = below[index]?.SubFunction ?? []
		for (const named of [record, ...subFunctions]) {
			const uuid = readAttribute({ record: named, name: 'uuid', defaults: 'none' })
			if (uuid) idByUuid.set(uuid, record.id)
		}
	})
	const allReferences = await tx.getRecordsByTagName('FunctionRef')
	// only the references to a composed Function need their ancestors read
	const references = allReferences.filter((reference) =>
		idByUuid.has(
			readAttribute({ record: reference, name: 'functionUuid', defaults: 'none' }) ?? '',
		),
	)
	const ancestries = await tx.findAncestorsOfEach(references)
	const sharedWith = new Map<string, Map<string, Scl.Ref<Scl.ElementsOf>>>()
	references.forEach(function readReference(reference, index) {
		const uuid = readAttribute({ record: reference, name: 'functionUuid', defaults: 'none' })
		const functionId = uuid ? idByUuid.get(uuid) : undefined
		const holder = (ancestries[index] ?? []).find((ancestor) =>
			COMPOSING_TAGS.has(ancestor.tagName),
		)
		if (!functionId || !holder || holder.id === ref.id) return
		const holders = sharedWith.get(functionId) ?? new Map()
		holders.set(holder.id, toRef(holder) as Scl.Ref<Scl.ElementsOf>)
		sharedWith.set(functionId, holders)
	})
	return [...sharedWith].map(([functionId, holders]) => ({
		element: { tagName: 'Function', id: functionId },
		sharedWith: [...holders.values()].map((holder) => ({
			tagName: holder.tagName,
			id: holder.id ?? '',
		})),
	}))
}
