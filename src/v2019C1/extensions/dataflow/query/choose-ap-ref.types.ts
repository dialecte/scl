import type { ControlBlockNode } from './ied-section.types'
import type { ConnectedApNode } from './read-connected-aps.types'

export type ChooseApRefParams = {
	controlBlock: ControlBlockNode
	/** The name of the IED holding the control block. */
	publisher: string
	/** The name of the subscriber IED. */
	subscriber: string
	/** The names of the access points of the subscriber IED. */
	subscriberAccessPoints: ReadonlySet<string>
	connections: readonly ConnectedApNode[]
}

/** The access point the rule names, or the access points a person chooses among. */
export type ApRefChoice = { apRef: string } | { apRef: undefined; candidates: string[] }
