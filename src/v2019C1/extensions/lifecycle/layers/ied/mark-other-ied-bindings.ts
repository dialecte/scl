import { groupNodes } from './group-nodes'

import type { GroupParams, MarkOtherIedBindingsParams } from './mark-other-ied-bindings.types'
import type { DiffNode } from '@/v2019C1/extensions/lifecycle/engine/diff.types'

/**
 * A removal (`removed`, or a `target-only` element whose removal is offered) of an IED's specification deleting an
 * LNode specified on it that the project bound to another IED waits for a decision (`requiresDecision:
 * 'unbinds-another-ied'`, suggested `skip`): the binding is the project's, the update does not take it away unasked.
 * The removal is read from the whole group (its primary, what it holds, its companions): an LNode removed inside a
 * bay's group counts as its own. Told from the specification as read once (`resolveSpecificationInstance`).
 */
export function markOtherIedBindings(params: MarkOtherIedBindingsParams): void {
	for (const group of params.groups) {
		const unbinds = removedNodes({ group }).some(
			(node) => node.instanceRef?.id !== undefined && params.unbinding.has(node.instanceRef.id),
		)
		if (!unbinds) continue
		group.requiresDecision = 'unbinds-another-ied'
		group.suggestedAction = 'skip'
	}
}

/** What a group removes: its nodes `removed`, or `target-only` (their removal offered). */
function removedNodes(params: GroupParams): DiffNode[] {
	return groupNodes({
		group: params.group,
		wanted: (node) => node.change === 'removed' || node.change === 'target-only',
	})
}
