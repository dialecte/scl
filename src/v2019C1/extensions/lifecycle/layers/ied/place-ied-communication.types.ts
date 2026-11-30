import type { IedCommunicationDescription } from './read-ied-communication.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { DiffPolicy } from '@/v2019C1/extensions/lifecycle/engine/diff-policy.types'
import type { PlaceholderLineages } from '@/v2019C1/extensions/lifecycle/engine/placeholder-lineages.types'
import type { MatchKey } from '@/v2019C1/extensions/lifecycle/scenario-policy.types'
import type { RedirectMapping } from '@/v2019C1/extensions/reference/transaction/apply-uuid-remap.types'
import type * as Core from '@dialecte/core'

export type IedCommunicationParams = {
	sourceQuery: Core.Query<Config>
	/** The IED of the source file placed. */
	iedRef: Scl.Ref<'IED'>
	/** The root of the project the IED is placed under. */
	anchor: Scl.Ref<'SCL'>
	matchKey: MatchKey
	placeholderLineages?: PlaceholderLineages
	/** The source elements an IED of the project stands for, on an update: a connection to one names the project's. */
	redirectMappings?: readonly RedirectMapping[]
	/** The name the IED is placed under: its connections are written naming it. Absent: as the source names it. */
	iedName?: string
	/** The IED's slice of the source Communication, when the caller read it with others'; absent: read here. */
	description?: IedCommunicationDescription
}

export type ReadCommunicationOfParams = {
	/** The IED of the source file placed. */
	iedRef: Scl.Ref<'IED'>
}

export type DescribeIedCommunicationParams = IedCommunicationParams & { diffPolicy: DiffPolicy }
