import { REVISION_OF_CONSTRAINT } from './change-ownership.constants'
import { CONFIGURATION_FILE_REVISION_STEP, REVISION_TAGS } from './revision-raises.constants'
import { textChangeOf } from './text-change'

import { VALUE_TAGS } from '@/v2019C1/extensions/data-model/query/read-value-types.constants'
import { readAttribute } from '@/v2019C1/helpers'

import type {
	PairedLogicalNode,
	ParameterFacts,
	ReadRevisionRaisesParams,
	RevisionDecisions,
} from './revision-raises.types'
import type { RevisionDecision } from './value-ownership.types'
import type { AnyTreeRecord } from '@dialecte/core'

/**
 * What the update does to the name plate revisions of the logical nodes of an IED, read before it writes (the report
 * lists it, the apply writes it): a value the project keeps different from the template's, while the update writes
 * other values the same revision counts (the template's, taken over, added or not settable), makes a new parameter set
 * — the revision of its logical node, and of the `LN0` of its logical device, becomes the greater of the project's and
 * the template's plus 10000 (`raise`). When the update writes none, the project's values stay as they were, and so does
 * the revision (`keep`). A revision the name plate does not state, or not a whole number, is left as it is.
 */
export function readRevisionRaises(params: ReadRevisionRaisesParams): RevisionDecisions {
	const { sourceTree, instanceTree, matches } = params
	const instances = new Map(Array.from(walk(instanceTree), (node) => [node.id, node]))
	const decided = findLogicalDevices(sourceTree).flatMap(function ofLogicalDevice(logicalDevice) {
		const paired = logicalDevice.tree
			.filter((child) => REVISION_TAGS.logicalNodes.has(child.tagName))
			.flatMap((source): PairedLogicalNode[] => {
				const instance = instances.get(matches.get(source.id) ?? '')
				return instance ? [{ source, instance }] : []
			})
		const own = paired.map((node) => ({ node, facts: parameterFacts({ ...params, ...node }) }))
		// a revision a logical node of the device changes: the one of its LN0 follows
		const changed = new Set(
			own.flatMap(({ facts }) => [...facts.kept].filter((revision) => facts.written.has(revision))),
		)
		// the parameters of a logical node of the device the update leaves as the project's: the revision of its LN0 follows
		const keptAcross = new Set(own.flatMap(({ facts }) => [...facts.kept]))
		return own.flatMap(({ node, facts }) => {
			const isLogicalNodeZero = node.source.tagName === REVISION_TAGS.logicalNodeZero
			return [...keptAcross].flatMap((revision) => {
				const raises =
					changed.has(revision) &&
					((facts.kept.has(revision) && facts.written.has(revision)) || isLogicalNodeZero)
				const keeps =
					!raises && (facts.kept.has(revision) || isLogicalNodeZero) && !facts.written.has(revision)
				const decision = raises ? ('raise' as const) : keeps ? ('keep' as const) : undefined
				return decision ? [{ node, revision, decision }] : []
			})
		})
	})
	return new Map(
		decided.flatMap(({ node, revision, decision }): [string, RevisionDecision][] => {
			const file = revisionValue({ node: node.source, revision })
			const project = revisionValue({ node: node.instance, revision })
			if (!file || !project) return []
			if (decision === 'keep') return [[file.id, { kind: 'keep' as const }]]
			const raised = raisedRevision({ file: file.value, project: project.value })
			return raised ? [[file.id, { kind: 'raise' as const, to: raised }]] : []
		}),
	)
}

/** The greater of the project's and the file's revision, plus 10000; none when either is not a whole number. */
function raisedRevision(params: { file: string; project: string }): string | undefined {
	const file = Number(params.file.trim())
	const project = Number(params.project.trim())
	if (!Number.isInteger(file) || !Number.isInteger(project) || params.file.trim() === '')
		return undefined
	return String(Math.max(file, project) + CONFIGURATION_FILE_REVISION_STEP)
}

/** A node and every node below it. */
function* walk(node: AnyTreeRecord): Generator<AnyTreeRecord> {
	yield node
	for (const child of node.tree) yield* walk(child)
}

function findLogicalDevices(node: AnyTreeRecord): AnyTreeRecord[] {
	return node.tagName === REVISION_TAGS.logicalDevice
		? [node]
		: node.tree.flatMap(findLogicalDevices)
}

/** The revisions counting the values a logical node holds that the update leaves different or writes. */
function parameterFacts(params: ReadRevisionRaisesParams & PairedLogicalNode): ParameterFacts {
	const { source, instance } = params
	const constraint = REVISION_OF_CONSTRAINT.get(params.constraints.get(source.id) ?? '')
	if (source.tagName === VALUE_TAGS.value) {
		if (!constraint) return { kept: new Set(), written: new Set() }
		const settable = params.settableValues.get(source.id)
		if (!textChangeOf({ sourceNode: source, instanceNode: instance }))
			return { kept: new Set(), written: new Set() }
		const writes =
			!settable ||
			params.takeOver.all ||
			params.takeOver.ids.has(instance.id) ||
			(settable.allowed !== undefined && !settable.allowed.has(instance.value.trim()))
		return writes
			? { kept: new Set(), written: new Set([constraint]) }
			: { kept: new Set([constraint]), written: new Set() }
	}
	const facts = source.tree.map((child, position): ParameterFacts => {
		const counterpart = counterpartOf({ instance, source, child, position })
		return counterpart
			? parameterFacts({ ...params, source: child, instance: counterpart })
			: {
					kept: new Set(),
					written: addedConstraints({ node: child, constraints: params.constraints }),
				}
	})
	return {
		kept: new Set(facts.flatMap((fact) => [...fact.kept])),
		written: new Set(facts.flatMap((fact) => [...fact.written])),
	}
}

/** The revisions counting the values of a subtree the update adds. */
function addedConstraints(params: {
	node: AnyTreeRecord
	constraints: ReadonlyMap<string, string>
}): Set<string> {
	const { node } = params
	const own =
		node.tagName === VALUE_TAGS.value
			? REVISION_OF_CONSTRAINT.get(params.constraints.get(node.id) ?? '')
			: undefined
	return new Set([
		...(own ? [own] : []),
		...node.tree.flatMap((child) => [...addedConstraints({ ...params, node: child })]),
	])
}

/** The child of the instance element standing for a child of the template's: by tag and name, a value by rank. */
function counterpartOf(params: {
	source: AnyTreeRecord
	instance: AnyTreeRecord
	child: AnyTreeRecord
	position: number
}): AnyTreeRecord | undefined {
	const { source, instance, child, position } = params
	function sameTag(node: AnyTreeRecord): boolean {
		return node.tagName === child.tagName
	}
	if (child.tagName === VALUE_TAGS.value) {
		const rank = source.tree.slice(0, position).filter(sameTag).length
		return instance.tree.filter(sameTag)[rank]
	}
	const name = nameOf(child)
	return instance.tree.find((node) => sameTag(node) && nameOf(node) === name)
}

function nameOf(record: AnyTreeRecord): string {
	return readAttribute({ record, name: 'name', defaults: 'none' })
}

/** The `Val` of a revision in a logical node's name plate. */
function revisionValue(params: {
	node: AnyTreeRecord
	revision: string
}): AnyTreeRecord | undefined {
	const { node, revision } = params
	return node.tree
		.find(
			(child) => child.tagName === VALUE_TAGS.object && nameOf(child) === REVISION_TAGS.namePlate,
		)
		?.tree.find((child) => child.tagName === VALUE_TAGS.attribute && nameOf(child) === revision)
		?.tree.find((child) => child.tagName === VALUE_TAGS.value)
}
