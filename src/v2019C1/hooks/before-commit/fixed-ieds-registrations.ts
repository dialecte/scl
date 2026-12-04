import {
	CLIENTS_CONTAINER_TAG,
	IED_NAME_PARENTS,
} from '@/v2019C1/extensions/dataflow/constants/subscribe.constants'
import { maxClientsOf } from '@/v2019C1/extensions/dataflow/query/max-clients-of'
import { isOwnFixIed, readProjectId } from '@/v2019C1/extensions/dataflow/query/own-fix-ied'

import type { Scl, Config } from '@/v2019C1/config'
import type { FixedIed, FixedIeds } from '@/v2019C1/hooks/shared/fixed-ied-writes.types'
import type * as Core from '@dialecte/core'

/**
 * The guarded IEDs the project exported itself (`isOwnFixIed`): the ones that take no client in their report control
 * blocks. Read only when the transaction creates a `ClientLN`, once per guarded IED.
 */
export async function readOwnFixIeds(
	query: Core.Query<Config>,
	params: { operations: readonly Scl.Operation[]; guarded: FixedIeds },
): Promise<ReadonlySet<string>> {
	const { operations, guarded } = params
	const own = new Set<string>()
	if (!operations.some((operation) => createdTag({ operation }) === 'ClientLN')) return own
	const projectId = await readProjectId(query)
	const ieds = await query.any.getRecordsByTagName('IED')
	for (const ied of ieds) {
		if (guarded.has(ied.id) && isOwnFixIed({ ancestry: [ied], projectId })) own.add(ied.id)
	}
	return own
}

/**
 * Whether a write inside a fix IED is a subscriber registered in a free control block instance, which the standard
 * allows an importing project to add: a created `IEDName` under a GOOSE / SV control block the document held already,
 * naming an IED the control block does not name yet, or a created `ClientLN` under a `RptEnabled` the document held
 * already, once the client count still fits its `max`, in an IED the project did not export itself. Nothing else is one.
 */
export async function isFreeInstanceRegistration(
	query: Core.Query<Config>,
	params: {
		operations: readonly Scl.Operation[]
		operation: Scl.Operation
		ied: FixedIed
		ownFixIeds: ReadonlySet<string>
	},
): Promise<boolean> {
	const { operations, operation, ied, ownFixIeds } = params
	if (operation.status !== 'created') return false
	const { newRecord } = operation
	const parent = newRecord.parent
	if (!parent) return false
	// a control block or a client container created by the same commit is no free instance
	const createdParent = operations.some(
		(other) => other.status === 'created' && other.newRecord.id === parent.id,
	)
	if (createdParent) return false
	if (newRecord.tagName === 'IEDName') {
		if (!IED_NAME_PARENTS.has(parent.tagName)) return false
		const siblings = await query.any.getChildren(parent, 'IEDName')
		return !siblings.some(
			(sibling) => sibling.id !== newRecord.id && sibling.value === newRecord.value,
		)
	}
	if (newRecord.tagName !== 'ClientLN' || parent.tagName !== CLIENTS_CONTAINER_TAG) return false
	if (ownFixIeds.has(ied.id)) return false
	// the container's own update holds its clients after the transaction
	const container = operations.findLast(
		(other) => other.status === 'updated' && other.newRecord.id === parent.id,
	)
	if (container?.status !== 'updated') return false
	const clients = container.newRecord.children.filter((child) => child.tagName === 'ClientLN')
	return clients.length <= maxClientsOf({ record: container.newRecord })
}

function createdTag(params: { operation: Scl.Operation }): string | undefined {
	const { operation } = params
	return operation.status === 'created' ? operation.newRecord.tagName : undefined
}
