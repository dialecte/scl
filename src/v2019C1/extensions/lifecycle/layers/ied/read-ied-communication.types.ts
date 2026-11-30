import type { LinkedSectionDescription } from '@/v2019C1/extensions/lifecycle/linked-sections/description.types'

export type IedCommunicationDescription = LinkedSectionDescription & {
	leaveOut: ReadonlySet<string>
	/** The IED's own `ConnectedAP`s (record ids): those naming it and one of its access points. */
	connections: ReadonlySet<string>
}
