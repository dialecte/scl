import type { Scl } from '@/v2019C1/config'

/** The record an operation writes: the one it leaves, or the one a delete removes. */
export function recordOfOperation(params: {
	operation: Scl.Operation
}): Scl.RawRecord<Scl.ElementsOf> {
	const { operation } = params
	return operation.status === 'deleted' ? operation.oldRecord : operation.newRecord
}
