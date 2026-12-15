import type { Scl } from '@/v2019C1/config'
import type { LinkedSectionDescription } from '@/v2019C1/extensions/lifecycle/linked-sections/description.types'

export type IedCommunicationDescription = LinkedSectionDescription & {
	leaveOut: ReadonlySet<string>
	/** The IED's own `ConnectedAP`s (record ids): those naming it and one of its access points. */
	connections: ReadonlySet<string>
	/** Where each of the IED's own connections sits: its `ConnectedAP` record id, and the record id of its `SubNetwork`. */
	connectionNetworks: ReadonlyMap<string, string>
}

/** An IED of a file, with its name there: whose Communication slice is read. */
export type CommunicationOfIed = { iedRef: Scl.Ref<'IED'>; iedName: string }

export type ReadIedCommunicationsParams = {
	/** The IEDs of the file. */
	ieds: readonly CommunicationOfIed[]
}

export type DescribeCommunicationParams = {
	/** The IED's access points. */
	accessPoints: readonly Scl.TrackedRecord<'AccessPoint'>[]
	iedName: string
	/** The file's own Communication sections, subnetworks and connections, read once. */
	communications: readonly Scl.TrackedRecord<'Communication'>[]
	networks: readonly Scl.TrackedRecord<'SubNetwork'>[]
	connections: readonly Scl.TrackedRecord<'ConnectedAP'>[]
}
