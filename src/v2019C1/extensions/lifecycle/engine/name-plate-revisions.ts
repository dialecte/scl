import {
	CONFIGURATION_FILE_REVISION_STEP,
	NAME_PLATE_TAGS,
	REVISION_OF_CONSTRAINT,
} from './name-plate-revisions.constants'
import { textChangeOf } from './text-change'

import { readAttribute } from '@/v2019C1/helpers'

import type {
	PairedLogicalNode,
	RaiseNamePlateRevisionsParams,
	RevisionRaise,
} from './name-plate-revisions.types'
import type { SettableValues } from './value-ownership.types'
import type { Config } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'
import type { AnyTreeRecord } from '@dialecte/core'

/**
 * Raise the name plate revisions of the logical nodes whose settable values the project kept different from the
 * template's: a change made in the configuration file raises the
 * revision by 10000, `paramRev` for a setting (`SE`, `SP`), `valRev` for a configuration value (`CF`). The revision of
 * the logical node holding the value rises, and the one of the `LN0` of its logical device. A revision the project
 * holds above the template's stays; a name plate stating none is left as it is: the attribute is optional.
 */
export async function raiseNamePlateRevisions(
	tx: Core.Transaction<Config>,
	params: RaiseNamePlateRevisionsParams,
): Promise<void> {
	const { sourceTree, instanceTree, matches, settableValues } = params
	const instances = indexById(instanceTree)
	const raises = findLogicalDevices(sourceTree).flatMap((logicalDevice) =>
		raisesOfLogicalDevice({ logicalDevice, matches, instances, settableValues }),
	)
	for (const raise of raises) await raiseRevision(tx, raise)
}

/** Every record of a tree, by id. */
function indexById(root: AnyTreeRecord): ReadonlyMap<string, AnyTreeRecord> {
	return new Map([[root.id, root], ...root.tree.flatMap((child) => [...indexById(child)])])
}

function findLogicalDevices(node: AnyTreeRecord): AnyTreeRecord[] {
	return node.tagName === NAME_PLATE_TAGS.logicalDevice
		? [node]
		: node.tree.flatMap(findLogicalDevices)
}

/** What a logical device raises: the revisions of its logical nodes holding a kept difference, and of its `LN0`. */
function raisesOfLogicalDevice(params: {
	logicalDevice: AnyTreeRecord
	matches: ReadonlyMap<string, string>
	instances: ReadonlyMap<string, AnyTreeRecord>
	settableValues: SettableValues
}): RevisionRaise[] {
	const { logicalDevice, matches, instances, settableValues } = params
	const paired = logicalDevice.tree
		.filter((child) => NAME_PLATE_TAGS.logicalNodes.has(child.tagName))
		.flatMap((source): PairedLogicalNode[] => {
			const instance = instances.get(matches.get(source.id) ?? '')
			return instance ? [{ source, instance }] : []
		})
	const own = paired.flatMap((node) =>
		[...changedRevisions({ source: node.source, instance: node.instance, settableValues })].map(
			(revision): RevisionRaise => ({ ...node, revision }),
		),
	)
	const logicalNodeZero = paired.find(
		(node) => node.source.tagName === NAME_PLATE_TAGS.logicalNodeZero,
	)
	const ofLogicalNodeZero = logicalNodeZero
		? [...new Set(own.map((raise) => raise.revision))].map((revision): RevisionRaise => ({
				...logicalNodeZero,
				revision,
			}))
		: []
	// a logical node holding the difference and the LN0 itself hold one raise each
	return [
		...own,
		...ofLogicalNodeZero.filter(
			(raise) =>
				!own.some(
					(held) => held.instance.id === raise.instance.id && held.revision === raise.revision,
				),
		),
	]
}

/** The revisions raised by the settable values of a logical node that differ from the template's. */
function changedRevisions(params: {
	source: AnyTreeRecord
	instance: AnyTreeRecord
	settableValues: SettableValues
}): Set<string> {
	const { source, instance, settableValues } = params
	if (source.tagName === NAME_PLATE_TAGS.value) {
		const revision = REVISION_OF_CONSTRAINT.get(settableValues.get(source.id)?.fc ?? '')
		return revision && textChangeOf({ sourceNode: source, instanceNode: instance })
			? new Set([revision])
			: new Set()
	}
	return new Set(
		source.tree.flatMap((child, position) => {
			const counterpart = counterpartOf({ source, instance, child, position })
			return counterpart
				? [...changedRevisions({ source: child, instance: counterpart, settableValues })]
				: []
		}),
	)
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
	if (child.tagName === NAME_PLATE_TAGS.value) {
		const rank = source.tree.slice(0, position).filter(sameTag).length
		return instance.tree.filter(sameTag)[rank]
	}
	const name = nameOf(child)
	return instance.tree.find((node) => sameTag(node) && nameOf(node) === name)
}

/** The `Val` of a revision in a logical node's name plate. */
function revisionOf(params: { node: AnyTreeRecord; revision: string }): AnyTreeRecord | undefined {
	const { node, revision } = params
	return node.tree
		.find(
			(child) =>
				child.tagName === NAME_PLATE_TAGS.object && nameOf(child) === NAME_PLATE_TAGS.namePlate,
		)
		?.tree.find(
			(child) => child.tagName === NAME_PLATE_TAGS.attribute && nameOf(child) === revision,
		)
		?.tree.find((child) => child.tagName === NAME_PLATE_TAGS.value)
}

/**
 * Write the revision of one name plate: the project's when above the template's, else the template's plus 10000 (the
 * apply wrote the template's, a revision never goes down).
 */
async function raiseRevision(tx: Core.Transaction<Config>, raise: RevisionRaise): Promise<void> {
	const file = revisionOf({ node: raise.source, revision: raise.revision })
	const project = revisionOf({ node: raise.instance, revision: raise.revision })
	if (!file || !project) return
	const fileRevision = Number(file.value.trim())
	const projectRevision = Number(project.value.trim())
	if (!Number.isInteger(fileRevision) || !Number.isInteger(projectRevision)) return
	if (projectRevision > fileRevision) return
	await tx.any.update(project, { value: String(fileRevision + CONFIGURATION_FILE_REVISION_STEP) })
}

function nameOf(record: AnyTreeRecord): string {
	return readAttribute({ record, name: 'name', defaults: 'none' })
}
