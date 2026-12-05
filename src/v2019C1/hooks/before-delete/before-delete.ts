import { syncMinRequestedScdFileOnDelete } from './min-requested-scd-file'
import { cleanOrphanedRefs } from './orphaned-refs'

import { createGuardReads } from '@/v2019C1/hooks/shared/guard-reads'

import type { Scl, Config } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'

/**
 * Before a record (and its subtree) is deleted, clean up external refs that
 * pointed to any UUID in the deleted subtree (see orphaned-refs.ts), and sync the
 * affected IEDs' minimum requested SCD file (see min-requested-scd-file.ts).
 */
export async function beforeDelete<GenericElement extends Scl.ElementsOf>(params: {
	record: Scl.RawRecord<GenericElement>
	query: Core.Query<Config>
}): Promise<Scl.Operation[]> {
	const { record, query } = params
	// one set of the guard's reads for the hook run: the cascade and the stamps share it
	const guard = createGuardReads(query)

	const orphanedRefOps = await cleanOrphanedRefs({ record, query, guard })
	const minRequestedScdFileOps = await syncMinRequestedScdFileOnDelete(query, { record, guard })

	return [...orphanedRefOps, ...minRequestedScdFileOps]
}
