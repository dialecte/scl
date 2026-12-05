import { REFERRER_NAMING_ATTRIBUTES } from './ref-paths.constants'

import { widen } from '@dialecte/core/helpers'

import {
	MAPPED_DATA_DEFAULT_ATTRIBUTES,
	PATH_CONTRIBUTING_ATTRIBUTES,
} from '@/v2019C1/extensions/reference'
import { derivedAttributesFollowing } from '@/v2019C1/extensions/reference/query/build/compose-derived-attributes'
import { readAttribute } from '@/v2019C1/helpers'
import {
	followDataSetRename,
	followTupleTargetRename,
	hasAttributeChange,
	mirrorSpecifiedNaming,
	followAncestry,
	reconcileLNodeBinding,
	reconcileMappedData,
	reconcileMappedDataBelow,
	reconcileReferrerRefPaths,
	reconcileSignalRolePaths,
	reconcileSignalAddresses,
	rebuildPathsOfNamedLNode,
	specifiedNamingChanged,
} from '@/v2019C1/hooks/shared'

import type { Scl, Config } from '@/v2019C1/config'
import type { GuardReads } from '@/v2019C1/hooks/shared/guard-reads.types'
import type * as Core from '@dialecte/core'

/**
 * When a target element is updated (e.g. renamed), recompute path attrs
 * on all ref elements pointing to it via UUID.
 *
 * Also handles ancestor renames: when a path-contributing attribute changes,
 * rebuilds ref paths for all descendant targets (e.g. renaming a Bay updates
 * FunctionRef paths that pass through it).
 *
 * When the updated record is a `DOS`/`SDS`/`DAS`, stores its implementation in canonical
 * form; when an `LNode` or a `DOS`/`SDS` change moves the default of the data below it, does
 * the same for every record below that names its implementation. When it
 * is any other referrer whose binding attributes (target uuid or companion DO/DA
 * names) changed, rebuilds its own path so name and uuid references stay in
 * agreement (the referrer-side counterpart of the after-created hook). A `FunctionRef` whose target
 * changed rebuilds the signal role paths below it.
 */
export async function updateRefPaths<GenericElement extends Scl.ElementsOf>(params: {
	query: Core.Query<Config>
	oldRecord: Scl.RawRecord<GenericElement>
	newRecord: Scl.RawRecord<GenericElement>
	/** The guard's reads of the hook run (absent: one set for the rename followed). */
	guard?: GuardReads
}): Promise<Scl.Operation[]> {
	const { oldRecord, newRecord, query, guard } = params
	const operations: Scl.Operation[] = []

	const previous = widen(oldRecord)
	const current = widen(newRecord)

	const mappedDataOp = await reconcileMappedData(query, { record: current })
	if (mappedDataOp) operations.push(mappedDataOp)

	const mappedDataDefaultAttributes = MAPPED_DATA_DEFAULT_ATTRIBUTES.get(current.tagName)
	if (
		mappedDataDefaultAttributes &&
		hasAttributeChange({
			oldRecord: previous,
			newRecord: current,
			names: mappedDataDefaultAttributes,
		})
	) {
		const mappedDataBelowOps = await reconcileMappedDataBelow(query, { record: current })
		operations.push(...mappedDataBelowOps)
	}

	const lnodeBindingOps = await reconcileLNodeBinding({
		oldRecord: previous,
		newRecord: current,
		query,
	})
	operations.push(...lnodeBindingOps)
	const signalAddressOps = await reconcileSignalAddresses(query, {
		oldRecord: previous,
		newRecord: current,
		pendingOperations: lnodeBindingOps,
	})
	operations.push(...signalAddressOps)
	const mirrorOps = await mirrorSpecifiedNaming(query, { oldRecord: previous, newRecord: current })
	operations.push(...mirrorOps)

	const referrerOps = await reconcileReferrerRefPaths({
		oldRecord: previous,
		newRecord: current,
		query,
	})
	operations.push(...referrerOps)
	const signalRoleOps = await reconcileSignalRolePaths({
		oldRecord: previous,
		newRecord: current,
		query,
	})
	operations.push(...signalRoleOps)

	const target = { tagName: newRecord.tagName, id: newRecord.id } as Scl.Ref<Scl.ElementsOf>
	const pathChanged = hasPathAttributeChange(oldRecord, newRecord)
	const ownPath =
		pathChanged || ownPathAttributeChanged({ oldRecord: previous, newRecord: current })
	// the referrers are looked up only when the update changes what they read of the element: its path or the uuid they
	// name it by (a lineage-only or type-id-only update changes nothing they hold)
	const references =
		pathChanged ||
		hasAttributeChange({
			oldRecord: previous,
			newRecord: current,
			names: REFERRER_NAMING_ATTRIBUTES,
		})
	const followOps =
		references || ownPath
			? await followAncestry(query, {
					roots: [{ root: target, references, ownPath, below: pathChanged }],
				})
			: []
	operations.push(...followOps)

	if (specifiedNamingChanged({ oldRecord: previous, newRecord: current })) {
		const namedLNodeOps = await rebuildPathsOfNamedLNode(query, { specNaming: current })
		operations.push(...namedLNodeOps)
	}

	// a reference inside an IED with the fix engineering right is left out: a hook has no list to give it to
	const { operations: tupleOperations } = await followTupleTargetRename(query, {
		oldRecord: previous,
		newRecord: current,
		guard,
	})
	operations.push(...tupleOperations)
	const followingAddressOps = await reconcileSignalAddressesOfFollowing(query, {
		followed: tupleOperations,
		pendingOperations: operations,
	})
	operations.push(...followingAddressOps)
	const dataSetOperations = await followDataSetRename(query, {
		oldRecord: previous,
		newRecord: current,
	})
	operations.push(...dataSetOperations)

	return operations
}

/**
 * The hooks do not run again on the operations they return: an LNode whose names `followed` a rename
 * (of the logical node it is mapped to, its logical device or its IED) writes the addresses of its
 * signals here, from the names it follows to. An address an earlier operation of this hook rebuilt
 * from the names the LNode had (`pendingOperations`) is written over.
 */
async function reconcileSignalAddressesOfFollowing(
	query: Core.Query<Config>,
	params: { followed: readonly Scl.Operation[]; pendingOperations: readonly Scl.Operation[] },
): Promise<Scl.Operation[]> {
	const { followed, pendingOperations } = params
	const signalOperations: Scl.Operation[] = []
	for (const operation of followed) {
		if (operation.status !== 'updated') continue
		const addressOperations = await reconcileSignalAddresses(query, {
			oldRecord: operation.oldRecord,
			newRecord: operation.newRecord,
			pendingOperations,
		})
		signalOperations.push(...addressOperations)
	}
	return signalOperations
}

/** Whether an attribute the record writes from its own path (a node's `pathName`) was edited. */
function ownPathAttributeChanged(params: {
	oldRecord: Scl.RawRecord<Scl.ElementsOf>
	newRecord: Scl.RawRecord<Scl.ElementsOf>
}): boolean {
	const { oldRecord, newRecord } = params
	const derived = derivedAttributesFollowing({ tagName: newRecord.tagName, follows: 'self' })
	if (!derived) return false
	const names = derived.attributes.map((attribute) => attribute.name)
	return hasAttributeChange({ oldRecord, newRecord, names })
}

function hasPathAttributeChange<GenericElement extends Scl.ElementsOf>(
	oldRecord: Scl.RawRecord<GenericElement>,
	newRecord: Scl.RawRecord<GenericElement>,
): boolean {
	for (const attrName of PATH_CONTRIBUTING_ATTRIBUTES) {
		const oldVal = readAttribute({
			record: oldRecord,
			name: attrName,
			defaults: 'none',
			fullObject: true,
		})?.value
		const newVal = readAttribute({
			record: newRecord,
			name: attrName,
			defaults: 'none',
			fullObject: true,
		})?.value
		if (oldVal !== newVal) return true
	}
	return false
}
