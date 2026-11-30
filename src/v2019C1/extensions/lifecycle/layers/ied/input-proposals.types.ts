import type { Config, Scl } from '@/v2019C1/config'
import type { InputProposals } from '@/v2019C1/extensions/lifecycle/contract.types'
import type {
	InputProposal,
	ReportInstance,
} from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { BoundIed } from '@/v2019C1/extensions/lifecycle/ied/bound-ieds.types'
import type * as Core from '@dialecte/core'
import type { AnyRawRecord } from '@dialecte/core'

/** What `readInputProposals` takes: the template, the IEDs the placement carries, and the project's root. */
export type ReadInputProposalsParams = {
	sourceQuery: Core.Query<Config>
	/** The IEDs of the template the placement carries, with their names. */
	carriedIeds: readonly Pick<BoundIed, 'ied' | 'name'>[]
	/** The project's root: an input names its IED by name, where it sits is not read. */
	projectRoot: Scl.Ref<'SCL'>
}

/** The inputs proposed for each carried IED, by the IED's record id in the template. */
export type InputProposalsByIed = ReadonlyMap<string, readonly InputProposal[]>

/** An input of a carried IED naming an IED the placement does not carry, with the IED it sits in. */
export type ExternalInput = { input: AnyRawRecord; iedId: string }

/** What `assertInputProposalsOffered` takes: the report's instances and the consumer's choice. */
export type AssertInputProposalsOfferedParams = {
	instances: readonly ReportInstance[]
	inputProposals: InputProposals | undefined
}

/** What `isExternalInput` takes: an input of a carried IED and the names of the IEDs carried. */
export type IsExternalInputParams = {
	input: AnyRawRecord
	carriedNames: ReadonlySet<string>
}

/** What `inputBindingsOf` takes: the report's instances and the consumer's choice. */
export type InputBindingsOfParams = {
	instances: readonly ReportInstance[]
	inputProposals: InputProposals | undefined
}
