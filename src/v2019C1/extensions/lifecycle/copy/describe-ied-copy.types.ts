import type { CopySource } from './copy.types'
import type { CopyRegistration } from './plan-copy-registrations.types'
import type { IedCopyPlan } from './plan-ied-copy.types'
import type { RenewedElement } from './renew-identifiers.types'
import type { Config, Scl } from '@/v2019C1/config'
import type {
	ControlBlockNode,
	IedNode,
	IedSection,
} from '@/v2019C1/extensions/dataflow/query/ied-section.types'
import type { DiffPolicy } from '@/v2019C1/extensions/lifecycle/engine/diff-policy.types'
import type {
	DecisionGroup,
	InstanceDiff,
	DecisionMap,
	OutsideReference,
	ReportedElement,
	ReportWarning,
} from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { PlaceholderLineages } from '@/v2019C1/extensions/lifecycle/engine/placeholder-lineages.types'
import type { SourceSubNetwork } from '@/v2019C1/extensions/lifecycle/layers/ied/connection-landings.types'
import type { PlacedIedClaim } from '@/v2019C1/extensions/lifecycle/layers/ied/ied-name-collision.types'
import type { IedOwnership } from '@/v2019C1/extensions/lifecycle/layers/ied/ied-ownership.types'
import type { RecordEdit } from '@/v2019C1/extensions/lifecycle/layers/ied/ied-process.types'
import type { IedCommunicationDescription } from '@/v2019C1/extensions/lifecycle/layers/ied/read-ied-communication.types'
import type * as Core from '@dialecte/core'

export type DescribeIedCopyParams = {
	/** The document the IED is read from. */
	sourceQuery: Core.Query<Config>
	copySource: CopySource
	ref: Scl.Ref<'IED'>
	anchor: Scl.Ref<'SCL'>
	/** The consumer's decisions; absent: every group at its suggestion (dropped). */
	decisions?: DecisionMap
	/** The name the copy claimed, when the caller claimed it already. */
	claim?: PlacedIedClaim
	diffPolicy: DiffPolicy
	placeholderLineages?: PlaceholderLineages
}

/** {@link DescribeIedCopyParams} for several IEDs copied as one set. */
export type DescribeIedCopiesParams = Omit<DescribeIedCopyParams, 'ref' | 'claim'> & {
	/** The IEDs, in the order they are named and their identifiers renewed. */
	refs: readonly Scl.Ref<'IED'>[]
	/** The names they claimed, one per IED in the same order, when the caller claimed them already. */
	claims?: readonly PlacedIedClaim[]
}

/** What the connections of the copied IED are written without. */
export type CopyCommunication = {
	/** The IED's slice of the source Communication, its addresses added to what it leaves out. */
	description: IedCommunicationDescription
	/** The source Communication's subnetworks, read once beside it. */
	sourceSubNetworks: ReadonlyMap<string, SourceSubNetwork>
	/** The addresses left out (record ids). */
	addressIds: ReadonlySet<string>
	/** The elements holding an address left out. */
	holders: readonly ReportedElement[]
}

/** A reference the copy keeps naming another IED, as the group of its family lists it. */
export type CopyReferenceRow = OutsideReference & { family: 'input' | 'output' }

/** The registrations the copy takes on the control blocks of other IEDs, and what its inputs fall back to. */
export type CopyRegistrations = {
	registrations: readonly CopyRegistration[]
	/** The control blocks they are written on, as the destination holds them. */
	blocks: ReadonlyMap<string, ControlBlockNode>
	/** The logical nodes holding the inputs, by source record id: the subscribers of the client registrations. */
	subscriberOf: ReadonlyMap<string, IedNode<'LN' | 'LN0'>>
	/** The inputs bound to a block that cannot register the copy (record ids). */
	fallback: ReadonlySet<string>
	/** The supervisions of those blocks (record ids): the copy no longer subscribes to what they supervise. */
	fallbackSupervisions: ReadonlySet<string>
	/** What a block that cannot register the copy tells. */
	warnings: readonly ReportWarning[]
}

/** Everything copying an IED writes or lists, read once: the report lists it, the apply writes it. */
export type IedCopyDescription = {
	plan: IedCopyPlan
	claim: PlacedIedClaim
	renewals: readonly RenewedElement[]
	communication: CopyCommunication
	/** What the connections add to the project's Communication, as placing them lists it (undefined: the IED is on no subnetwork). */
	communicationDiff: InstanceDiff | undefined
	registrations: CopyRegistrations
	/** The groups of references the consumer decides, one per family. */
	groups: readonly DecisionGroup[]
	/** Source records the copy does not write: the plan's, the addresses, the inputs it falls back for. */
	leaveOut: ReadonlySet<string>
	/** Attribute edits of the clone: the plan's and those of the fallback. The renewals are written with the clone. */
	edits: readonly RecordEdit[]
	ownership: IedOwnership | undefined
	warnings: readonly ReportWarning[]
}

export type ReadCopyRegistrationsParams = {
	sourceQuery: Core.Query<Config>
	copySource: CopySource
	/** The IED copied. */
	ref: Scl.Ref<'IED'>
	plan: IedCopyPlan
	claim: PlacedIedClaim
	/** The IED section of the document the IED is read from, and of the project it is copied into. */
	sourceSection: IedSection
	destinationSection: IedSection
	/** What the connections add to the project's Communication: the subnetworks they land on are the ones it pairs. */
	communicationDiff: InstanceDiff | undefined
}
