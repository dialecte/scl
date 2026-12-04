import { DEFAULT_MAX_CLIENTS, IED_NAME_PARENTS } from './fixed-ieds-registrations.constants'

import { readAttribute } from '@/v2019C1/helpers'

import type { Scl, Config } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'

/**
 * Whether a write inside a fix IED is a subscriber registered in a free control block instance, which the standard
 * allows an importing project to add: a created `IEDName` under a GOOSE / SV control block, or a created `ClientLN`
 * under a `RptEnabled` the document already held, once the client count still fits its `max`. Nothing else is one.
 */
export async function isFreeInstanceRegistration(
	query: Core.Query<Config>,
	params: { operations: readonly Scl.Operation[]; operation: Scl.Operation },
): Promise<boolean> {
	const { operations, operation } = params
	if (operation.status !== 'created') return false
	const { newRecord } = operation
	const parent = newRecord.parent
	if (!parent) return false
	if (newRecord.tagName === 'IEDName') return IED_NAME_PARENTS.has(parent.tagName)
	if (newRecord.tagName !== 'ClientLN' || parent.tagName !== 'RptEnabled') return false
	const createdParent = operations.some(
		(other) => other.status === 'created' && other.newRecord.id === parent.id,
	)
	if (createdParent) return false
	const rptEnabled = await query.any.getRecord(parent)
	if (!rptEnabled) return false
	const max = Number(
		readAttribute({ record: rptEnabled, name: 'max', defaults: 'none' }) ?? DEFAULT_MAX_CLIENTS,
	)
	const clients = rptEnabled.children.filter((child) => child.tagName === 'ClientLN')
	return clients.length <= max
}
