import { REFERENCE_UUID_ATTRIBUTES } from './net-stamp-operations.constants'

import {
	MIN_REQUESTED_SCD_DESCRIPTIVE_ATTRIBUTES,
	MIN_REQUESTED_SCD_IED_IGNORED_ATTRIBUTES,
} from '@/v2019C1/constants'
import { LINEAGE } from '@/v2019C1/extensions/lifecycle/constraints'
import { readAttribute } from '@/v2019C1/helpers'
import { changedAttributeNames } from '@/v2019C1/hooks/shared'
import { recordOfOperation } from '@/v2019C1/hooks/shared/operation-record'

import type { NetParams, NetEnds } from './net-stamp-operations.types'
import type { Scl } from '@/v2019C1/config'

/**
 * The operations of a commit netted per record, in the order the records were first written: a record's first old state
 * to its last new state. A record created then deleted, or changed and changed back, is dropped; an update left over
 * counts only when it changes the configuration ({@link countsAsConfiguration}).
 */
export function netStampOperations({ operations }: NetParams): Scl.Operation[] {
	const ends = new Map<string, NetEnds>()
	for (const operation of operations) {
		const record = recordOfOperation({ operation })
		const key = `${record.tagName}:${record.id}`
		const known = ends.get(key)
		const before = operation.status === 'created' ? undefined : operation.oldRecord
		const after = operation.status === 'deleted' ? undefined : operation.newRecord
		ends.set(key, known ? { before: known.before, after } : { before, after })
	}
	const netted: Scl.Operation[] = []
	for (const { before, after } of ends.values()) {
		if (!before && !after) continue
		if (!before && after) netted.push({ status: 'created', newRecord: after } as Scl.Operation)
		else if (before && !after)
			netted.push({ status: 'deleted', oldRecord: before, newRecord: undefined } as Scl.Operation)
		else if (before && after && countsAsConfiguration({ before, after }))
			netted.push({ status: 'updated', oldRecord: before, newRecord: after } as Scl.Operation)
	}
	return netted
}

/**
 * Whether an update left over changes the configuration of the IED holding the record: its text, or an attribute that
 * is no lineage, no description and, for an IED, no engineering right or owner; a reference uuid filled in where there
 * was none does not count (the names, so the address, are the same), a replaced one does.
 */
function countsAsConfiguration({
	before,
	after,
}: NetEnds & {
	before: NonNullable<NetEnds['before']>
	after: NonNullable<NetEnds['after']>
}): boolean {
	if (before.value !== after.value) return true
	return changedAttributeNames({ oldRecord: before, newRecord: after }).some(
		(name) =>
			!LINEAGE.has(name) &&
			!MIN_REQUESTED_SCD_DESCRIPTIVE_ATTRIBUTES.has(name) &&
			(after.tagName !== 'IED' || !MIN_REQUESTED_SCD_IED_IGNORED_ATTRIBUTES.has(name)) &&
			!isFilledInCompanion({ before, name }),
	)
}

/** A reference uuid of the registry (`lnUuid`, `srcCBUuid`...) the record did not hold before. */
function isFilledInCompanion({
	before,
	name,
}: {
	before: Scl.RawRecord<Scl.ElementsOf>
	name: string
}): boolean {
	return (
		REFERENCE_UUID_ATTRIBUTES.get(before.tagName)?.has(name) === true &&
		!readAttribute({ record: before, name, defaults: 'none' })
	)
}
