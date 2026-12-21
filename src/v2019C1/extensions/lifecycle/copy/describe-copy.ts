import { COPY_REFERENCE_DEFAULTS_BY_VERB } from './copy.constants'
import { listCopyRefusals } from './list-copy-refusals'
import {
	describeDroppedReferences,
	describeReferenceGroups,
	planCopyReferences,
} from './plan-copy-references'
import { planCopyUnbinds } from './plan-copy-unbinds'
import { readCopyTrees } from './read-copy-trees'

import { judgeKeyTaken } from '@/v2019C1/extensions/lifecycle/constraints/judge-key-taken'
import { CROSS_CUTTING_SATELLITE_TAGS } from '@/v2019C1/extensions/lifecycle/cross-cutting/applied-satellites.constants'
import { allGroups } from '@/v2019C1/extensions/lifecycle/engine/diff'
import { findComposedFunctionRefs } from '@/v2019C1/extensions/lifecycle/instance/composed-functions'
import { placedFunctionTag } from '@/v2019C1/extensions/lifecycle/layers/function/placed-function-tag'
import { PLACED_FUNCTION_TAGS } from '@/v2019C1/extensions/lifecycle/layers/function/placed-function-tag.constants'
import { createLandingOf } from '@/v2019C1/extensions/lifecycle/layers/topology/source-landing'

import type { CopyDescription, DescribeCopyParams } from './copy.types'
import type { BayCopyScope } from './plan-bay-copy.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { KeyTaken } from '@/v2019C1/extensions/lifecycle/constraints/judge-key-taken.types'
import type { DiffNode, DiffReport } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { LevelLandings } from '@/v2019C1/extensions/lifecycle/layers/topology/source-landing.types'
import type * as Core from '@dialecte/core'
import type { AnyTreeRecord } from '@dialecte/core'

/**
 * What a copy's report tells besides what it places, read from what it copies (its trees read in one walk): the LNodes
 * it releases from their IED (`unbinds`, written by the apply as listed), the refusals its commit would raise
 * (`refusals`), and, by group id, the group of each root it places (the Function, or the Application and each Function
 * it composes) whose key a sibling where it lands holds already, with the values the engine numbers instead
 * (`keysTaken`, written by the apply as proposed).
 */
export async function describeCopy(
	query: Core.Query<Config>,
	params: DescribeCopyParams,
): Promise<CopyDescription> {
	const { target, report, copySource, bayCopyScope } = params
	const { sourceQuery, anchor } = target
	const rootRefs = await readRootRefs({ target, sourceQuery, bayCopyScope })
	const rootIds = new Set(rootRefs.map((root) => root.id ?? ''))
	const satelliteRefs = listedSatellites({ report }).filter((ref) => !rootIds.has(ref.id ?? ''))
	const read = await readCopyTrees(sourceQuery, { refs: [...rootRefs, ...satelliteRefs] })
	// a satellite held inside a root is read with it
	const inRoots = new Set(read.filter((tree) => rootIds.has(tree.id)).flatMap(idsOf))
	const trees = read.filter((tree) => rootIds.has(tree.id) || !inRoots.has(tree.id))
	const unbinds = planCopyUnbinds({
		trees: trees.filter((tree) => rootIds.has(tree.id)),
		travellingIeds: new Set((bayCopyScope?.copiedIeds ?? []).map(({ name }) => name)),
	})
	// where the content of each level row lands, as the report lists it: the one answer the refusals and the keys read
	const landingOf = createLandingOf({ landings: listLevelLandings({ report }) })
	const refusals = await listCopyRefusals({ query, sourceQuery, trees, unbinds, anchor, landingOf })
	// judged in the order the apply places them — each function, then the application —, each told apart from those
	// placed before it, as `placeUniquely` numbers them in turn
	const groupOf = new Map(
		allGroups(report).flatMap((group) => {
			const sourceId = group.primary.sourceRef?.id
			return group.change === 'added' && sourceId && rootIds.has(sourceId)
				? [[sourceId, group.id] as const]
				: []
		}),
	)
	const keysTaken = new Map<string, KeyTaken>()
	// what the copy placed before, per element it lands under: a root is told apart only from those beside it
	const placedBefore = new Map<string, AnyTreeRecord[]>()
	// each root placed before, by the id it is judged under, to the source element it is a copy of
	const copiesOf = new Map<string, KeyTaken['takenBy']>()
	for (const [index, rootRef] of [...rootRefs.slice(1), ...rootRefs.slice(0, 1)].entries()) {
		const root = trees.find((tree) => tree.id === rootRef.id)
		const groupId = groupOf.get(rootRef.id ?? '')
		if (!root || !groupId) continue
		// the copied root (the application, placed last) under the anchor; a function where its level's row lands it
		const isCopiedRoot = index === rootRefs.length - 1
		const landing = (!isCopiedRoot && root.parent && landingOf([root.parent])) || anchor
		const beside = placedBefore.get(landing.id ?? '') ?? []
		const { keyTaken } = await judgeKeyTaken(query, {
			parentRef: landing,
			tagName: placedTagOf({ root, anchor: landing }),
			candidate: attributesOf(root),
			placedBefore: beside,
		})
		if (keyTaken) {
			keysTaken.set(groupId, {
				...keyTaken,
				takenBy: copiesOf.get(keyTaken.takenBy.id) ?? keyTaken.takenBy,
			})
		}
		const placed = withValues({
			record: root,
			values: keyTaken?.proposed ?? {},
			id: `placed-${copiesOf.size}`,
		})
		copiesOf.set(placed.id, { tagName: root.tagName, id: root.id, copyOf: true })
		placedBefore.set(landing.id ?? '', [...beside, placed])
	}
	// the references the copy carries out of what it copies, classified against the document it is pasted into: one group
	// per family and class the consumer decides, and those dropped with no choice
	// an application copied from another document brings the roles the target holds none of: they are written whole, so
	// what they name outside the copy is judged like what the roots name
	const createdRoles =
		target.verb === 'asd' && copySource === 'other-document' ? listCreatedRoles({ report }) : []
	const plan = await planCopyReferences({
		roots: [...rootRefs, ...createdRoles],
		sourceQuery,
		destinationQuery: query,
		copySource,
	})
	return {
		unbinds,
		refusals,
		keysTaken,
		referenceGroups: describeReferenceGroups({
			plan,
			suggested: COPY_REFERENCE_DEFAULTS_BY_VERB[target.verb],
		}),
		droppedReferences: describeDroppedReferences({ plan }),
		judgedReferences: new Set(plan.references.flatMap((reference) => reference.holder.id ?? [])),
	}
}

/** The roots the copy places, the copied one first: an Application and the functions it composes, a Bay and the functions its Applications compose outside it. */
async function readRootRefs(params: {
	target: DescribeCopyParams['target']
	sourceQuery: Core.Query<Config>
	bayCopyScope: BayCopyScope | undefined
}): Promise<Scl.Ref<Scl.ElementsOf>[]> {
	const { target, sourceQuery, bayCopyScope } = params
	if (target.verb === 'asd') {
		return [target.ref, ...(await findComposedFunctionRefs(sourceQuery, target.ref))]
	}
	if (target.verb === 'ssd') {
		return [target.ref, ...(bayCopyScope?.outsideFunctionRefs ?? [])]
	}
	return [target.ref]
}

/** Where the report lands the content of each level row, by the row's source record id: the element it maps onto. */
function listLevelLandings(params: { report: DiffReport }): LevelLandings {
	const landings = new Map<string, Scl.Ref<Scl.ElementsOf>>()
	for (const mapping of params.report.instances.flatMap((instance) => instance.mappings)) {
		if (mapping.kind !== 'level' || !mapping.mapping || !('existing' in mapping.mapping)) continue
		landings.set(mapping.id, mapping.mapping.existing)
	}
	return landings
}

/** The roles the report lists to be created in the target (the row maps onto none): the application copies them whole. */
export function listCreatedRoles(params: { report: DiffReport }): Scl.Ref<'AllocationRole'>[] {
	return params.report.instances
		.flatMap((instance) => instance.mappings)
		.filter(
			(mapping) =>
				mapping.kind === 'shared' &&
				mapping.tagName === 'AllocationRole' &&
				(!mapping.mapping || 'create' in mapping.mapping),
		)
		.map((mapping) => ({ tagName: 'AllocationRole', id: mapping.sourceId ?? mapping.id }))
}

/** The satellites the report lists added (variables, behaviours) outside the roots: what the copy places with them. */
function listedSatellites(params: { report: DiffReport }): Scl.Ref<Scl.ElementsOf>[] {
	const listed = new Map<string, Scl.Ref<Scl.ElementsOf>>()
	function visit(node: DiffNode): void {
		const source = node.sourceRef
		if (node.change === 'added' && source?.id && CROSS_CUTTING_SATELLITE_TAGS.has(node.tagName)) {
			listed.set(source.id, { tagName: node.tagName, id: source.id } as Scl.Ref<Scl.ElementsOf>)
		}
		for (const child of node.children) visit(child)
	}
	for (const group of allGroups(params.report)) {
		for (const node of [group.primary, ...group.companions]) visit(node)
	}
	return [...listed.values()]
}

/** The record ids of a tree, its root included. */
function idsOf(node: AnyTreeRecord): string[] {
	return [node.id, ...node.tree.flatMap(idsOf)]
}

/** The tag a root is placed as under the anchor: a function is the tag of its family the definition admits there. */
function placedTagOf(params: {
	root: AnyTreeRecord
	anchor: Scl.Ref<Scl.ElementsOf>
}): Scl.ElementsOf {
	const { root, anchor } = params
	return PLACED_FUNCTION_TAGS.includes(root.tagName as Scl.ElementsOf)
		? placedFunctionTag(anchor)
		: (root.tagName as Scl.ElementsOf)
}

/** A record's attributes by name. */
function attributesOf(record: AnyTreeRecord): Record<string, string | undefined> {
	return Object.fromEntries(record.attributes.map((attribute) => [attribute.name, attribute.value]))
}

/**
 * A root as placed: its key's values the ones the engine proposes, under an id of its own (`id`) so it is told apart
 * from the source element it is read from, which may sit where it lands.
 */
function withValues(params: {
	record: AnyTreeRecord
	values: Readonly<Record<string, string>>
	id: string
}): AnyTreeRecord {
	const { record, values, id } = params
	return {
		...record,
		id,
		attributes: record.attributes.map((attribute) =>
			attribute.name in values ? { ...attribute, value: values[attribute.name] } : attribute,
		),
	}
}
