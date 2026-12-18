import { annotateInstance, clearAnnotations, sourceToTargetMap } from './correlate'

import { describe, expect, it } from 'vitest'

import type { AppliedTargets } from './correlate.types'
import type { DiffNode, DiffReport, ReportInstance } from './diff.types'
import type { AnyRefOrRecord } from '@dialecte/core'

// Minimal refs — annotateInstance only reads `id`/`tagName`.
function ref(tagName: string, id: string): AnyRefOrRecord {
	return { tagName, id } as AnyRefOrRecord
}

function node(partial: Partial<DiffNode> & Pick<DiffNode, 'change' | 'tagName'>): DiffNode {
	return { children: [], ...partial }
}

function instance(tree: DiffNode, groups: ReportInstance['groups'] = []): ReportInstance {
	return { title: 't', linked: false, upToDate: false, tree, groups, mappings: [] }
}

describe('sourceToTargetMap', () => {
	it('maps each source id to its target ref', () => {
		const cloneMappings = [
			{ source: { ...ref('Function', 's1'), attributes: [] }, target: ref('Function', 'a1') },
			{ source: { ...ref('LNode', 's2'), attributes: [] }, target: ref('LNode', 'a2') },
		] as unknown as Parameters<typeof sourceToTargetMap>[0]
		const map = sourceToTargetMap(cloneMappings)
		expect(map.get('s1')).toEqual(ref('Function', 'a1'))
		expect(map.get('s2')).toEqual(ref('LNode', 'a2'))
	})
})

describe('annotateInstance', () => {
	it('matched/modified/unchanged nodes resolve appliedRef to their own instanceRef', () => {
		const tree = node({
			change: 'unchanged',
			tagName: 'Function',
			sourceRef: ref('Function', 's-root'),
			instanceRef: ref('Function', 'i-root'),
			children: [
				node({
					change: 'modified',
					tagName: 'LNode',
					sourceRef: ref('LNode', 's-ln'),
					instanceRef: ref('LNode', 'i-ln'),
				}),
			],
		})
		annotateInstance({ reportInstance: instance(tree), added: new Map() })
		expect(tree.appliedRef).toEqual(ref('Function', 'i-root'))
		expect(tree.children[0]!.appliedRef).toEqual(ref('LNode', 'i-ln'))
	})

	it('added nodes resolve appliedRef via the added map keyed by sourceRef.id', () => {
		const added: AppliedTargets = new Map([['s-new', ref('SubFunction', 'a-new')]])
		const tree = node({
			change: 'unchanged',
			tagName: 'Function',
			instanceRef: ref('Function', 'i-root'),
			children: [
				node({ change: 'added', tagName: 'SubFunction', sourceRef: ref('SubFunction', 's-new') }),
			],
		})
		annotateInstance({ reportInstance: instance(tree), added })
		expect(tree.children[0]!.appliedRef).toEqual(ref('SubFunction', 'a-new'))
	})

	it('removed nodes get no appliedRef', () => {
		const tree = node({
			change: 'unchanged',
			tagName: 'Function',
			instanceRef: ref('Function', 'i-root'),
			children: [
				node({ change: 'removed', tagName: 'LNode', instanceRef: ref('LNode', 'i-gone') }),
			],
		})
		annotateInstance({ reportInstance: instance(tree), added: new Map() })
		expect(tree.children[0]!.appliedRef).toBeUndefined()
	})

	it('annotates external companion subtrees (satellites outside the instance root)', () => {
		const companion = node({
			change: 'added',
			tagName: 'FunctionCategory',
			sourceRef: ref('FunctionCategory', 's-cat'),
		})
		const tree = node({
			change: 'unchanged',
			tagName: 'Function',
			instanceRef: ref('Function', 'i-root'),
		})
		const groups: ReportInstance['groups'] = [
			{
				id: 'g1',
				change: 'added',
				title: 'added FunctionCategory',
				primary: companion,
				companions: [companion],
				dependsOn: [],
				suggestedAction: 'accept',
			},
		]
		const added: AppliedTargets = new Map([['s-cat', ref('FunctionCategory', 'a-cat')]])
		annotateInstance({ reportInstance: instance(tree, groups), added })
		expect(companion.appliedRef).toEqual(ref('FunctionCategory', 'a-cat'))
	})

	it('two instances of one template annotate independently (multi-instance disambiguation)', () => {
		function makeTree(): DiffNode {
			return node({
				change: 'unchanged',
				tagName: 'Function',
				instanceRef: ref('Function', 'i'),
				children: [
					node({ change: 'added', tagName: 'LNode', sourceRef: ref('LNode', 's-shared') }),
				],
			})
		}
		const treeA = makeTree()
		const treeB = makeTree()
		annotateInstance({
			reportInstance: instance(treeA),
			added: new Map([['s-shared', ref('LNode', 'a-A')]]),
		})
		annotateInstance({
			reportInstance: instance(treeB),
			added: new Map([['s-shared', ref('LNode', 'a-B')]]),
		})
		expect(treeA.children[0]!.appliedRef).toEqual(ref('LNode', 'a-A'))
		expect(treeB.children[0]!.appliedRef).toEqual(ref('LNode', 'a-B'))
	})
})

// A group's primary is a node of its own when the group is not built from the tree: a group of references, or an
// element group whose primary is a copy of the tree node. Every node of every group is annotated and cleared.
describe('annotateInstance and clearAnnotations - every node of every group, its primary included', () => {
	function tree(): DiffNode {
		return node({ change: 'unchanged', tagName: 'IED', instanceRef: ref('IED', 'i-ied') })
	}

	function referencesGroup(params: {
		primary: DiffNode
		companions: DiffNode[]
	}): ReportInstance['groups'][number] {
		const { primary, companions } = params
		return {
			id: 'outside-references:output',
			change: 'added',
			title: 'keep references output',
			primary,
			companions,
			dependsOn: [],
			suggestedAction: 'skip',
			kind: 'references',
		}
	}

	it('a group of references, its primary written and a companion not written -> the primary carries what it became, the companion none', () => {
		const primary = node({
			change: 'added',
			tagName: 'ExtCtrl',
			sourceRef: ref('ExtCtrl', 's-kept'),
		})
		const companion = node({
			change: 'added',
			tagName: 'ExtCtrl',
			sourceRef: ref('ExtCtrl', 's-not-written'),
		})
		const added: AppliedTargets = new Map([['s-kept', ref('ExtCtrl', 'a-kept')]])

		annotateInstance({
			reportInstance: instance(tree(), [referencesGroup({ primary, companions: [companion] })]),
			added,
		})

		expect([primary.appliedRef, companion.appliedRef]).toEqual([
			ref('ExtCtrl', 'a-kept'),
			undefined,
		])
	})

	it('an element group whose primary is a copy of its tree node -> the copy carries the same element as the tree node', () => {
		const child = node({ change: 'added', tagName: 'LNode', sourceRef: ref('LNode', 's-ln') })
		const root = node({ ...tree(), children: [child] })
		const copyOfChild = { ...child, children: [] }
		const group: ReportInstance['groups'][number] = {
			id: 'LNode:s-ln',
			change: 'added',
			title: 'added LNode',
			primary: copyOfChild,
			companions: [],
			dependsOn: [],
			suggestedAction: 'accept',
		}

		annotateInstance({
			reportInstance: instance(root, [group]),
			added: new Map([['s-ln', ref('LNode', 'a-ln')]]),
		})

		expect([child.appliedRef, copyOfChild.appliedRef]).toEqual([
			ref('LNode', 'a-ln'),
			ref('LNode', 'a-ln'),
		])
	})

	it('a group of references annotated by an earlier run -> clearAnnotations leaves its primary with none', () => {
		const primary = node({
			change: 'added',
			tagName: 'ExtCtrl',
			sourceRef: ref('ExtCtrl', 's-kept'),
			appliedRef: ref('ExtCtrl', 'a-earlier'),
		})
		const reportInstance = instance(tree(), [referencesGroup({ primary, companions: [] })])

		const report: DiffReport = {
			instances: [reportInstance],
			needsDecisions: false,
			summary: { added: 0, removed: 0, modified: 0, moved: 0, kept: 0 },
			mappings: [],
			templateInstances: [],
		}
		clearAnnotations({ report })

		expect(primary.appliedRef).toBeUndefined()
	})
})
