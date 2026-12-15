import type { Config, Scl } from '@/v2019C1/config'
import type { SclFileType } from '@/v2019C1/extensions/reference/transaction'
import type * as Core from '@dialecte/core'

export type PlanIedOwnershipParams = {
	sourceQuery: Core.Query<Config>
	/** The IED of the source file placed. */
	iedRef: Scl.Ref<'IED'>
	/** The project the IED joins: its Header id is the owner it keeps. */
	destinationQuery: Core.Query<Config>
	/** The type of file the source is. */
	fileType: SclFileType | undefined
}

/** The IED of a source file, already read, and the project it joins. */
export type OwnershipOfParams = {
	ied: Scl.RawRecord<'IED'>
	/** The same IED, as a warning names it. */
	iedRef: Scl.Ref<'IED'>
	/** The project: its Header id is the owner it keeps. */
	destinationQuery: Core.Query<Config>
	/** The owner the project's IED names, for an update: an owner equal to it is the project's own, never taken. */
	keptOwner?: string
}

/** What the IED of a file loses when the project takes it as its own: listed, and removed from the placed IED. */
export type IedOwnershipTaken = {
	code: 'ied-ownership-taken'
	/** The source IED. */
	ied: Scl.Ref<'IED'>
	/** The engineering right it held (`fix`, `dataflow`): not written, the project holds the full right. */
	engRight?: string
	/** The project it named its owner: not written, the IED is the project's. */
	owner?: string
}

export type IedOwnership = {
	/** The attributes the placed IED is written without. */
	cleared: Readonly<Record<string, undefined>>
	warning: IedOwnershipTaken
}

export type TakeIedOwnershipParams = {
	/** The IED as placed. */
	placed: Scl.Ref<'IED'>
	ownership: IedOwnership | undefined
}
