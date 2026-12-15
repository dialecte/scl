import { OWNERSHIP_TAKEN_FILE_TYPES } from './ied-ownership.constants'

import { ENGINEERING_RIGHT_ATTRIBUTE } from '@/v2019C1/constants/attribute-names.constants'
import { PARTIAL_ENGINEERING_RIGHTS } from '@/v2019C1/extensions/lifecycle/extract/query/export-options.constants'
import { readProjectHeaderId } from '@/v2019C1/extensions/lifecycle/extract/query/read-project-header-id'
import { readAttributes } from '@/v2019C1/helpers'

import type {
	IedOwnership,
	OwnershipOfParams,
	PlanIedOwnershipParams,
	TakeIedOwnershipParams,
} from './ied-ownership.types'
import type { Config, Scl } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'

/**
 * What the IED of a file loses when the project takes it as its own (a file of `OWNERSHIP_TAKEN_FILE_TYPES`, an IID): the
 * `fix` or `dataflow` engineering right (the project holds the full right, the default) and an `owner` that is not the
 * project's Header id (the project owns it, the default); `undefined` when it holds neither, or for another file. One
 * read of the IED; the project's Header id is read only when an owner is compared.
 */
export async function planIedOwnership(
	params: PlanIedOwnershipParams,
): Promise<IedOwnership | undefined> {
	const { sourceQuery, iedRef, destinationQuery, fileType } = params
	if (!fileType || !OWNERSHIP_TAKEN_FILE_TYPES.has(fileType)) return undefined
	const ied = await sourceQuery.getRecord(iedRef)
	if (!ied) return undefined
	return ownershipOf({ ied, iedRef, destinationQuery })
}

/**
 * `planIedOwnership` of an IED already read, whatever its file: what it loses, its `owner` compared with the owner the
 * project's IED keeps (`keptOwner`, an update's) and with the project's Header id, read only when the IED names another
 * owner than `keptOwner`.
 */
export async function ownershipOf(params: OwnershipOfParams): Promise<IedOwnership | undefined> {
	const { ied, iedRef, destinationQuery, keptOwner } = params
	const { engRight, owner } = readAttributes({ record: ied, defaults: 'none' })
	const rightTaken = PARTIAL_ENGINEERING_RIGHTS.some((right) => right === engRight)
	const ownerTaken =
		owner && owner !== keptOwner
			? owner !==
				(await readProjectHeaderId(destinationQuery, {
					detail: `the project names itself in no Header id, the owner ${owner} of the IED placed cannot be compared with it`,
				}))
			: false
	if (!rightTaken && !ownerTaken) return undefined
	return {
		cleared: {
			...(rightTaken ? { [ENGINEERING_RIGHT_ATTRIBUTE]: undefined } : {}),
			...(ownerTaken ? { ['owner' satisfies Scl.AttributesOf<'IED'>]: undefined } : {}),
		},
		warning: {
			code: 'ied-ownership-taken',
			ied: iedRef,
			...(rightTaken ? { engRight } : {}),
			...(ownerTaken ? { owner } : {}),
		},
	}
}

/** The placed IED written without what the project takes over (see `planIedOwnership`); nothing when it takes nothing. */
export async function takeIedOwnership(
	tx: Core.Transaction<Config>,
	params: TakeIedOwnershipParams,
): Promise<void> {
	const { placed, ownership } = params
	if (!ownership) return
	await tx.update(placed, { attributes: ownership.cleared })
}
