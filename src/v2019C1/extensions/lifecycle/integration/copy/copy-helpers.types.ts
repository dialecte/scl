import type { Config, Scl } from '@/v2019C1/config'
import type { IedCollisions, Resolution } from '@/v2019C1/extensions/lifecycle/contract.types'
import type { DiffReport } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type * as Core from '@dialecte/core'

/** The copy of an IED: the IED, the project root it lands under, what to do when its name is taken. */
export type IedCopyCase = {
	verb: 'ied'
	ref: Scl.Ref<'IED'>
	anchor: Scl.Ref<'SCL'>
	collisions?: IedCollisions
}

/** The copy of a Bay of an SSD: the Bay (a level named instead is refused) and the VoltageLevel it is pasted under. */
export type SsdCopyCase = {
	verb: 'ssd'
	ref: Scl.Ref<'Bay'>
	anchor: Scl.Ref<Scl.ElementsOf>
	/** The IEDs carried with the Bay, copied as one set. */
	copiedIeds?: readonly Scl.Ref<'IED'>[]
}

/** A copy inside one document: the verb, the element copied and the parent it is pasted under, by record id. */
export type CopyCase =
	| { verb: 'fsd'; ref: Scl.Ref<'Function' | 'SubFunction'>; anchor: Scl.Ref<Scl.ElementsOf> }
	| { verb: 'asd'; ref: Scl.Ref<'Application'>; anchor: Scl.Ref<Scl.ElementsOf> }
	| SsdCopyCase
	| IedCopyCase

export type CopyParams = {
	/** The document the element is copied in: the source and the target of the copy. */
	document: Scl.Document
	copy: CopyCase
	/** What the consumer resolved, given to the report and to the apply. */
	resolution?: Resolution
	/** The decisions of the consumer, read from the report. Default: none, every group at its suggested action. */
	decide?: (report: DiffReport) => NonNullable<Resolution['decisions']>
}

/** A copy read from another document: the document it is pasted into (`target`) and the query of the one it reads. */
export type CopyFromParams = Omit<CopyParams, 'document'> & {
	target: Scl.Document
	sourceQuery: Core.Query<Config>
}
