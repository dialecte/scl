import { readLiveTargetUuids } from './read-live-target-uuids'

import { getAttributeRules } from '@dialecte/core/utils'

import { SCL_DIALECTE_CONFIG } from '@/v2019C1/config'
import { readAttribute } from '@/v2019C1/helpers'

import type {
	ConstraintScope,
	ConstraintViolation,
	FieldDefaults,
} from './find-constraint-violation.types'
import type { Config, Scl } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'

/**
 * Detect whether placing a `childTag` element with the given `candidate` attribute
 * values under `parentRef` would violate a scoped-uniqueness constraint declared on
 * the parent (e.g. two children with the same `name` under one Bay). Schema-driven:
 * reads the parent's `constraints` as declared where the parent sits (one tag may carry
 * different rules under different parents) and compares the candidate's key fields
 * against the existing children the constraint selects.
 *
 * Returns the first violation found, or `null` if the candidate is unique.
 * `excludeId` skips a specific existing child (e.g. the element itself when
 * re-checking after a rename).
 */
export async function findConstraintViolation(
	query: Core.Query<Config>,
	params: {
		parentRef: Scl.Ref<Scl.ElementsOf>
		childTag: string
		candidate: Record<string, string | undefined>
		excludeId?: string
		/** How a key field the element does not write is read (see `findViolationInScope`). Default: `stored`. */
		fieldDefaults?: FieldDefaults
	},
): Promise<ConstraintViolation | null> {
	const { parentRef, childTag, candidate, excludeId, fieldDefaults } = params
	const scope = await readConstraintScope(query, { parentRef, childTag })
	return findViolationInScope({ scope, candidate, excludeId, fieldDefaults })
}

/**
 * What a `childTag` placed under `parentRef` is compared with: the uniqueness constraints that
 * select it, as declared where the parent sits, and the parent's children. Read once, then any
 * number of candidates is checked in memory with {@link findViolationInScope}.
 */
export async function readConstraintScope(
	query: Core.Query<Config>,
	params: { parentRef: Scl.Ref<Scl.ElementsOf>; childTag: string },
): Promise<ConstraintScope> {
	const { parentRef, childTag } = params

	const parentDefinition = await query.getDefinition(parentRef)
	const constraints = constraintsSelecting({ parentDefinition, childTag })
	if (constraints.length === 0) return { constraints, children: [] }

	// direct children via the parent's tree (staged-aware: reflects siblings added earlier in the
	// same transaction, unlike the parent record's cached children)
	const tree = await query.any.getTree(parentRef)
	const children = tree?.tree ?? []
	const liveTargetUuids = await readLiveTargetUuids(query, { childTag, children })
	return { constraints, children, ...(liveTargetUuids ? { liveTargetUuids } : {}) }
}

/**
 * The uniqueness constraints declared on a parent (as its definition reads where it sits) that compare the
 * `childTag` children it holds directly: unique and key constraints of one child step, on attributes. Pure: a
 * caller walking a tree it already holds builds each {@link ConstraintScope} from it without a read.
 */
export function constraintsSelecting(params: {
	parentDefinition: Pick<Core.ResolvedDefinition, 'constraints'> | undefined
	childTag: string
}): Core.IdentityConstraint[] {
	const { parentDefinition, childTag } = params
	return (parentDefinition?.constraints ?? []).filter(
		(constraint) =>
			(constraint.kind === 'unique' || constraint.kind === 'key') &&
			constraintFields(constraint).length > 0 &&
			selectsChild({ constraint, tag: childTag }),
	)
}

/** The first constraint of `scope` the `candidate` breaks, or `null`. Pure. */
export function findViolationInScope(params: {
	scope: ConstraintScope
	candidate: Record<string, string | undefined>
	excludeId?: string
	/** How a key field the element does not write is read. Default: `stored`. */
	fieldDefaults?: FieldDefaults
}): ConstraintViolation | null {
	const { scope, candidate, excludeId } = params
	if (params.fieldDefaults === 'schema') return findViolationBySchema(params)

	for (const constraint of scope.constraints) {
		const fields = constraintFields(constraint)
		// the candidate must carry every key field to collide meaningfully
		if (fields.length === 0 || fields.some((field) => candidate[field] === undefined)) continue

		for (const selected of selectedBy({ constraint, children: scope.children })) {
			if (selected.id === excludeId) continue
			if (
				fields.every(
					(field) =>
						readAttribute({ record: selected, name: field, defaults: 'none', fullObject: true })
							?.value === candidate[field],
				)
			) {
				return { constraint: constraint.name, fields, offendingId: selected.id }
			}
		}
	}

	return null
}

/**
 * `findViolationInScope` reading each key field with its schema value when the element does not write it: the
 * candidate read as an element of its sibling's kind.
 */
function findViolationBySchema(params: {
	scope: ConstraintScope
	candidate: Record<string, string | undefined>
	excludeId?: string
}): ConstraintViolation | null {
	const { scope, candidate, excludeId } = params
	for (const constraint of scope.constraints) {
		const fields = constraintFields(constraint)
		if (fields.length === 0) continue
		for (const selected of selectedBy({ constraint, children: scope.children })) {
			if (selected.id === excludeId) continue
			const candidateKey = effectiveKey({
				record: { ...selected, attributes: attributesOf(candidate) },
				fields,
			})
			const selectedKey = effectiveKey({ record: selected, fields })
			if (!candidateKey || !selectedKey) continue
			if (fields.every((_, at) => candidateKey[at] === selectedKey[at]))
				return { constraint: constraint.name, fields, offendingId: selected.id }
		}
	}
	return null
}

/**
 * An element's key under a uniqueness constraint: each field's value, else its schema fixed value or default (an absent
 * `prefix` of a logical node is `''`). `undefined` when a field is absent with neither: the element is then outside the
 * constraint, as the schema reads it.
 */
function effectiveKey(params: {
	record: Core.AnyTreeRecord
	fields: readonly string[]
}): (string | undefined)[] | undefined {
	const { record, fields } = params
	const key = fields.map(function fieldValue(field) {
		const stored = readAttribute({ record, name: field, defaults: 'none', fullObject: true })?.value
		if (stored !== undefined) return stored
		const rules = getAttributeRules({
			dialecteConfig: SCL_DIALECTE_CONFIG,
			record,
			attributeName: field,
		})
		return rules.fixed ?? rules.default
	})
	return key.some((value) => value === undefined) ? undefined : key
}

/** A candidate's attributes as a record holds them, each one it writes. */
function attributesOf(
	candidate: Record<string, string | undefined>,
): Core.AnyTreeRecord['attributes'] {
	return Object.entries(candidate).flatMap(([name, value]) =>
		value === undefined ? [] : [{ name, value }],
	) as Core.AnyTreeRecord['attributes']
}

/**
 * Whether a constraint selects a child placed directly under the element it is declared on: a selector path of one
 * step, from the element itself (not `.//`), whose name test admits its tag. A longer path selects deeper elements
 * only; a `.//` path makes the constraint document-wide (`uniqueUUID` on `SCL`) - a placement does not rename for
 * it, validation checks it. The namespace is left to the elements compared.
 */
function selectsChild(params: { constraint: Core.IdentityConstraint; tag: string }): boolean {
	const { constraint, tag } = params
	return childPaths(constraint).some(
		(path) => path.steps[0]?.name === undefined || path.steps[0]?.name === tag,
	)
}

/** The children of the parent a constraint's child paths select: those whose name and namespace the step admits. */
function selectedBy(params: {
	constraint: Core.IdentityConstraint
	children: readonly Core.AnyTreeRecord[]
}): Core.AnyTreeRecord[] {
	const { constraint, children } = params
	return children.filter((node) =>
		childPaths(constraint).some((path) => {
			const [step] = path.steps
			const nameMatches = step?.name === undefined || step.name === node.tagName
			const namespaceMatches =
				step?.namespace === undefined || step.namespace === node.namespace.uri
			return nameMatches && namespaceMatches
		}),
	)
}

/** The selector paths of a constraint that reach the children of the element it is declared on. */
function childPaths(constraint: Core.IdentityConstraint): Core.IdentityConstraint['selector'] {
	return constraint.selector.filter((path) => path.steps.length === 1 && !path.deep)
}

/**
 * The attributes a constraint compares, one per field: a field whose every alternative reads the same attribute in
 * no namespace of the selected element itself. Any other field - an element's text, a deeper path - leaves the
 * constraint out of these comparisons: none is returned.
 */
export function constraintFields(constraint: Core.IdentityConstraint): string[] {
	const names = constraint.fields.map((alternatives) => {
		const read = alternatives.map((path) =>
			path.steps.length === 0 && path.attribute?.namespace === '' ? path.attribute.name : undefined,
		)
		const [first] = read
		return first !== undefined && read.every((name) => name === first) ? first : undefined
	})
	return names.every((name): name is string => name !== undefined) ? names : []
}
