import iidWithInputLeftOut from '../../apply/fixtures/iid-p1-with-a-system-input-from-x-carrying-a-uuid.xml?raw'
import projectEmpty from '../../apply/fixtures/project-p-empty.xml?raw'
import { importSource, onlyIed, projectRoot } from '../../apply/ied-placement-test-steps'
import { withoutLeftOut } from './prune-left-out'

import { describe, expect, it } from 'vitest'

import { createSclTestProject } from '@/v2019C1/test'

import type {
	DecisionGroup,
	DiffNode,
	InstanceDiff,
} from '@/v2019C1/extensions/lifecycle/engine/diff.types'

/** A leaf or branch node of a diff, added from the source record `id`. */
function nodeOf(params: { id: string; children?: DiffNode[] }): DiffNode {
	return {
		change: 'added',
		tagName: 'ExtRef',
		sourceRef: { tagName: 'ExtRef', id: params.id },
		children: params.children ?? [],
	}
}

/** A group deciding `primary`, accepted by default. */
function groupOf(params: { id: string; primary: DiffNode }): DecisionGroup {
	return {
		id: params.id,
		change: 'added',
		title: params.id,
		primary: params.primary,
		companions: [],
		dependsOn: [],
		suggestedAction: 'accept',
	}
}

/** Every node of a tree, itself included. */
function nodesOf(node: DiffNode): DiffNode[] {
	return [node, ...node.children.flatMap(nodesOf)]
}

describe('withoutLeftOut - a trimmed report keeps one object per node', () => {
	it('an IID with no connection placed with an input left out → every group primary and companion is the object of its node in the tree', async () => {
		const { project, target } = await createSclTestProject({
			sourceXml: projectEmpty,
			targetXml: projectEmpty,
		})
		if (!target) throw new Error('target required')
		const sourceQuery = await importSource({
			project,
			xml: iidWithInputLeftOut,
			fileName: 'P1.iid',
		})
		const ref = await onlyIed({ sourceQuery })
		const anchor = await projectRoot(target.document.query)
		const report = await target.document.query.lifecycle.report({
			verb: 'ied',
			sourceQuery,
			ref,
			anchor,
			scenario: 'fork',
		})
		expect(report.instances.length).toBeGreaterThan(0)
		for (const instance of report.instances) {
			const inTree = new Set(nodesOf(instance.tree))
			expect(instance.groups.length).toBeGreaterThan(0)
			for (const group of instance.groups) {
				expect(inTree.has(group.primary)).toBe(true)
				for (const companion of group.companions) expect(inTree.has(companion)).toBe(true)
			}
		}
	})

	it('a group whose primary is outside the tree, an input cleared with the data it names → its primary pruned as a copy, the original untouched', () => {
		const inTree = nodeOf({ id: 'in', children: [nodeOf({ id: 'keep' }), nodeOf({ id: 'cut' })] })
		const outside = nodeOf({
			id: 'out',
			children: [nodeOf({ id: 'keep-too' }), nodeOf({ id: 'cut' })],
		})
		const instanceDiff = {
			root: nodeOf({ id: 'root', children: [inTree] }),
			groups: [groupOf({ id: 'g1', primary: inTree }), groupOf({ id: 'g2', primary: outside })],
			summary: { added: 5, removed: 0, modified: 0, moved: 0, kept: 0 },
		} satisfies InstanceDiff

		const pruned = withoutLeftOut({ instanceDiff, leaveOut: new Set(['cut']) })

		const [inTreeGroup, outsideGroup] = pruned.groups
		expect(inTreeGroup?.primary.children.map((child) => child.sourceRef?.id)).toEqual(['keep'])
		expect(outsideGroup?.primary).toEqual({ ...outside, children: [nodeOf({ id: 'keep-too' })] })
		expect(outsideGroup?.primary).not.toBe(outside)
		expect(outside.children).toHaveLength(2)
		expect(inTree.children).toHaveLength(2)
	})
})
