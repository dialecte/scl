import type { AnyTrackedRecord } from '@dialecte/core'

/** The IED of the project an update would change, and the operation that asks. */
export type FrozenIedParams = {
	instance: AnyTrackedRecord
	operation: string
}
