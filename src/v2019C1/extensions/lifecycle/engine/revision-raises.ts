import { REVISION_OF_CONSTRAINT } from './change-ownership.constants'
import {
	CONFIGURATION_FILE_REVISION_STEP,
	REVISION_TAGS,
	REVISION_VALUE_TYPE,
} from './revision-raises.constants'
import { textChangeOf } from './text-change'
import { threeWayDecisionOf } from './three-way'

import { VALUE_TAGS } from '@/v2019C1/extensions/data-model/query/read-value-types.constants'
import { raiseRevision } from '@/v2019C1/extensions/lifecycle/layers/ied/conf-rev'
import { readAttribute } from '@/v2019C1/helpers'

import type {
	PairedLogicalNode,
	ParameterFacts,
	ReadRevisionRaisesParams,
	RevisionDecisions,
} from './revision-raises.types'
import type { ThreeWayOutcome, ThreeWayView } from './three-way.types'
import type { RevisionDecision } from './value-ownership.types'
import type { RevisionRefusal } from '@/v2019C1/extensions/lifecycle/layers/ied/conf-rev.types'
import type { AnyTreeRecord } from '@dialecte/core'

/**
 * What the update does to the name plate revisions of the logical nodes of an IED, read before it writes (the report
 * lists it, the apply writes it): a value the project keeps different from the template's, while the update writes
 * other values the same revision counts (the template's, taken over, added or not settable), makes a new parameter set
 * — the revision of its logical node, and of the `LN0` of its logical device, becomes the greater of the project's and
 * the template's plus 10000 (`raise`). When the update writes none, the project's values stay as they were, and so does
 * the revision (`keep`). The `LN0` stands for the device: it is raised when any logical node of the device keeps a
 * value and the update writes one the revision counts anywhere in the device. A revision the name plate does not state
 * is left as it is; one that is not a whole number is not raised (the file's is written).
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
		const own = paired.map((node) => ({
			node,
			facts: parameterFacts({ ...params, ...node, instances }),
		}))
		// the parameter set of the device: what any of its logical nodes keeps, and what the update writes in any
		const keptInDevice = new Set(own.flatMap(({ facts }) => [...facts.kept]))
		const writtenInDevice = new Set(own.flatMap(({ facts }) => [...facts.written]))
		return own.flatMap(({ node, facts }) => {
			// the LN0 stands for the device, the others for themselves
			const isLogicalNodeZero = node.source.tagName === REVISION_TAGS.logicalNodeZero
			const kept = isLogicalNodeZero ? keptInDevice : facts.kept
			const written = isLogicalNodeZero ? writtenInDevice : facts.written
			return [...kept].flatMap((revision) => {
				const decision = written.has(revision) ? ('raise' as const) : ('keep' as const)
				return [{ node, revision, decision }]
			})
		})
	})
	return new Map(
		decided.flatMap(({ node, revision, decision }): [string, RevisionDecision][] => {
			const file = revisionValue({ node: node.source, revision })
			const project = revisionValue({ node: node.instance, revision })
			if (!file || !project) return []
			if (decision === 'keep') return [[file.id, { kind: 'keep' as const }]]
			const raised = raisePairedRevision({ file: file.value, project: project.value })
			if ('next' in raised) return [[file.id, { kind: 'raise' as const, to: raised.next }]]
			return [[file.id, { kind: 'refused' as const, revision, ...raised }]]
		}),
	)
}

/**
 * The greater of the project's and the file's revision, plus 10000, as `paramRev` and `valRev` (`INT32`) hold it. Refused
 * (`invalid`, the value that is none) when either is no integer INT32 holds, or (`overflow`, the greater) when the sum
 * passes INT32: nothing is raised then, the caller says so.
 */
export function raisePairedRevision(params: {
	file: string
	project: string
}): { next: string } | { refusal: RevisionRefusal; value: string } {
	const written = [params.file.trim(), params.project.trim()]
	const unreadable = written.find(
		(value) => 'refusal' in raiseRevision({ value, step: 0, type: REVISION_VALUE_TYPE }),
	)
	if (unreadable !== undefined) return { refusal: 'invalid', value: unreadable }
	const greater = written.reduce((kept, other) => (BigInt(kept) >= BigInt(other) ? kept : other))
	const raised = raiseRevision({
		value: greater,
		step: CONFIGURATION_FILE_REVISION_STEP,
		type: REVISION_VALUE_TYPE,
	})
	return 'next' in raised ? raised : { refusal: raised.refusal, value: greater }
}

// dialecte-allow shared-export-changed: exported unchanged so the dataflow verbs raise a paramRev as the update does
/** The greater of the project's and the file's revision, plus 10000; none when it is refused (`raisePairedRevision`). */
export function raisedRevision(params: { file: string; project: string }): string | undefined {
	const raised = raisePairedRevision(params)
	return 'next' in raised ? raised.next : undefined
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
function parameterFacts(
	params: ReadRevisionRaisesParams &
		PairedLogicalNode & { instances: ReadonlyMap<string, AnyTreeRecord> },
): ParameterFacts {
	const { source, instance } = params
	const constraint = REVISION_OF_CONSTRAINT.get(params.constraints.get(source.id) ?? '')
	if (source.tagName === VALUE_TAGS.value) {
		if (!constraint) return { kept: new Set(), written: new Set() }
		const settable = params.settableValues.get(source.id)
		if (!textChangeOf({ sourceNode: source, instanceNode: instance }))
			return { kept: new Set(), written: new Set() }
		const compared = params.threeWay.values.get(source.id)
		const writes = compared
			? comparedWrites({
					outcome: compared.outcome,
					view: params.threeWay,
					instanceId: instance.id,
				})
			: !settable ||
				params.takeOver.all ||
				params.takeOver.ids.has(instance.id) ||
				(settable.allowed !== undefined && !settable.allowed.has(instance.value.trim()))
		return writes
			? { kept: new Set(), written: new Set([constraint]) }
			: { kept: new Set([constraint]), written: new Set() }
	}
	const facts = source.tree.map((child): ParameterFacts => {
		const counterpart = params.instances.get(params.matches.get(child.id) ?? '')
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

/**
 * Whether the update writes a settable value compared with the version the IED was placed from: when the newer version
 * changed it alone, or the consumer took its value over; otherwise the project's stays (kept, or a conflict not decided).
 */
function comparedWrites(params: {
	outcome: ThreeWayOutcome
	view: ThreeWayView
	instanceId: string
}): boolean {
	if (params.outcome === 'theirs') return true
	return threeWayDecisionOf({ view: params.view, instanceId: params.instanceId }) === 'take'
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
