import { REVISION_LEVELS } from './param-rev-operations.constants'

import { toRawRecord, widen } from '@dialecte/core/helpers'

import { SCL_DIALECTE_CONFIG } from '@/v2019C1/config'

import type { ParamRevOperationsParams, RevisionLevel, Raw } from './param-rev-operations.types'
import type { Scl } from '@/v2019C1/config'
import type { ParamRevPlan } from '@/v2019C1/extensions/dataflow/transaction/param-rev.types'
import type * as Core from '@dialecte/core'

// dialecte-allow duplicate-read: that one writes through the transaction of a verb; this stages operations in the commit, which has none
/**
 * The operations that write the revisions `planParamRevs` raises, as the commit stages them: the `Val` the instance
 * holds takes the new value; a name plate the instance lacks is created from the part that exists down (data object,
 * data attribute, `Val`, each with its `name` only: the type holds the rest) and the existing parent gains the new
 * child. It writes what `raiseParamRevs` writes through the transaction, but as operations a commit step stages (a hook
 * has no transaction to write through). A record another write staged is read as that write left it (`pending`), so no write is lost.
 */
export function paramRevOperations(params: ParamRevOperationsParams): Scl.Operation[] {
	const { raises, pending } = params
	return raises.flatMap((raise) => operationsOf({ raise, pending }))
}

function operationsOf(params: {
	raise: ParamRevPlan
	pending: ParamRevOperationsParams['pending']
}): Scl.Operation[] {
	const { raise, pending } = params
	const { plate, to } = raise
	if (plate.val) {
		const current = currentOf({ record: toRaw(plate.val), pending })
		return [{ status: 'updated', oldRecord: current, newRecord: { ...current, value: to } }]
	}
	const holder = currentOf({ record: holderOf({ plate }), pending })
	const levels = REVISION_LEVELS.slice(plate.dai ? 2 : plate.doi ? 1 : 0)
	const created = newRecords({ levels, holder, to })
	return [
		...created.map((record) => ({
			status: 'created' as const,
			oldRecord: undefined,
			newRecord: record,
		})),
		{
			status: 'updated',
			oldRecord: holder,
			newRecord: {
				...holder,
				children: [...holder.children, { id: created[0].id, tagName: levels[0].tagName }],
			},
		},
	]
}

/** The records of the levels, the topmost first, each holding the one below it and the value at the bottom. */
function newRecords(params: { levels: readonly RevisionLevel[]; holder: Raw; to: string }): Raw[] {
	const { levels, holder, to } = params
	const ids = levels.map(() => crypto.randomUUID())
	return levels.map((level, index) => {
		const parentId = index === 0 ? holder.id : ids[index - 1]
		const id = ids[index]
		const name = [{ name: 'name' as const, value: level.name ?? '' }]
		const namespace = SCL_DIALECTE_CONFIG.namespaces.default
		if (level.tagName === 'DOI') {
			const record: Scl.RawRecord<'DOI'> = {
				id,
				tagName: 'DOI',
				namespace,
				attributes: name,
				value: '',
				parent: { id: parentId, tagName: holder.tagName === 'LN0' ? 'LN0' : 'LN' },
				children: [{ id: ids[index + 1], tagName: 'DAI' }],
			}
			return widen(record)
		}
		if (level.tagName === 'DAI') {
			const record: Scl.RawRecord<'DAI'> = {
				id,
				tagName: 'DAI',
				namespace,
				attributes: name,
				value: '',
				parent: { id: parentId, tagName: 'DOI' },
				children: [{ id: ids[index + 1], tagName: 'Val' }],
			}
			return widen(record)
		}
		const record: Scl.RawRecord<'Val'> = {
			id,
			tagName: 'Val',
			namespace,
			attributes: [],
			value: to,
			parent: { id: parentId, tagName: 'DAI' },
			children: [],
		}
		return widen(record)
	})
}

function currentOf(params: { record: Raw; pending: ParamRevOperationsParams['pending'] }): Raw {
	return params.pending.get(params.record.id) ?? params.record
}

/** The deepest part of the name plate the instance holds: its data attribute, else its data object, else the logical node. */
function holderOf(params: { plate: ParamRevPlan['plate'] }): Raw {
	const { plate } = params
	const part = plate.dai ?? plate.doi
	return toRaw(part ?? plate.node.record)
}

/** The name plate parts come from shared reads over `IedNode.record`, which is untyped (`AnyRawRecord`): a read typed by tag is not available here, so the record takes its tag's type once, here. */
function toRaw(record: Core.AnyTrackedRecord | Core.AnyRawRecord): Raw {
	return toRawRecord(record) as unknown as Raw
}
