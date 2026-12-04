import { isForeignElement, isTransparentElement } from '@/v2019C1/helpers/transparent-elements'

import type {
	HeldElements,
	HoldsKnownElementParams,
	WalkNodeParams,
	WrapperRef,
} from './private-wrappers.types'
import type { AnyTreeRecord } from '@dialecte/core'

/**
 * The children of a matched element the walk pairs, as the tree shows them: what an SCL `Private` holding XML of other
 * namespaces only (a vendor's data) surfaces as the element's children is that wrapper's, compared whole by
 * {@link diffPrivateWrappers}, never element by element. What a wrapper of the dialecte's own extension surfaces stays.
 */
export function walkedChildrenOf(params: WalkNodeParams): AnyTreeRecord[] {
	const { node } = params
	const opaque = opaqueWrapperIds({ node })
	if (opaque.size === 0) return node.tree
	return node.tree.filter((child) => !(child.parent && opaque.has(child.parent.id)))
}

/**
 * The SCL `Private` wrappers of an element whose surfaced content is a vendor's XML only, by their record ids: an added
 * subtree lists each as one node instead of the elements it holds.
 */
export function opaqueWrappersOf(params: WalkNodeParams): Map<string, WrapperRef> {
	const { node } = params
	const byWrapper = new Map<string, HeldElements>()
	for (const child of node.tree) {
		const wrapper = child.parent
		if (!wrapper || wrapper.id === node.id || !isTransparentElement(wrapper.tagName)) continue
		const held = byWrapper.get(wrapper.id)
		byWrapper.set(wrapper.id, {
			wrapper: { tagName: wrapper.tagName, id: wrapper.id },
			elements: [...(held?.elements ?? []), child],
		})
	}
	const opaque = new Map<string, WrapperRef>()
	for (const [wrapperId, { wrapper, elements }] of byWrapper) {
		if (elements.every((element) => !holdsKnownElement({ element }))) opaque.set(wrapperId, wrapper)
	}
	return opaque
}

function opaqueWrapperIds(params: WalkNodeParams): Set<string> {
	return new Set(opaqueWrappersOf(params).keys())
}

/** Whether an element or anything under it is of a namespace the definition declares for its tag. */
export function holdsKnownElement(params: HoldsKnownElementParams): boolean {
	const { element } = params
	if (!isForeignElement({ record: element })) return true
	return element.tree.some((child) => holdsKnownElement({ element: child }))
}
