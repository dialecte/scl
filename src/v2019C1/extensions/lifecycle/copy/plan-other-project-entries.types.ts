import type { Config, Scl } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'

export type PlanOtherProjectEntriesParams = {
	/** The document the IED is copied from. */
	sourceQuery: Core.Query<Config>
	/** The IED copied. */
	ref: Scl.Ref<'IED'>
}

/** A holder of an IED's minimum SCD file entries, with the entries it holds. */
export type EntryHolder = {
	holder: Core.AnyTrackedRecord
	entries: Core.AnyTrackedRecord[]
}

export type OtherProjectEntryIdsParams = {
	/** The holders of the source IED (an IED has at most one). */
	holders: readonly EntryHolder[]
	/** The Header uuid of the project the copy lands in. */
	fileUuid: string
}
