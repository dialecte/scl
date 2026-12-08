import type { Scl } from '@/v2019C1/config'

/**
 * The access point the copy's registration names, as the writer's rule reads it: `settled` when the rule finds the
 * subscriber's access point on the publisher's subnetwork; otherwise the `candidates` it returns and the access point the
 * original's registration on the same block names (`original`), if any.
 */
export type RegistrationApRef = {
	settled?: string
	candidates: readonly string[]
	original?: string
}

/** A control block the copy's kept inputs name, as the source holds it. */
export type RegistrationBlock = {
	block: { tagName: 'GSEControl' | 'SampledValueControl' | 'ReportControl'; id: string }
	publisher: { name: string; engRight?: 'fix' | 'dataflow' }
	/** The IEDs it lists already (`IEDName`, `ClientLN`). */
	listed: readonly string[]
	/** A report control block: the clients its `RptEnabled@max` allows, and the clients it holds. */
	clients?: { max: number; held: number }
	/** The logical nodes of the copy whose inputs name the block. */
	subscribedLogicalNodes: readonly Scl.Ref<'LN' | 'LN0'>[]
	apRef: RegistrationApRef
}

export type PlanCopyRegistrationsParams = {
	/** The copy: its claimed name. */
	subscriber: { name: string }
	blocks: readonly RegistrationBlock[]
}

/** What the copy takes on one control block of a publisher. */
export type CopyRegistration = {
	block: RegistrationBlock['block']
	/** `unsettled`: no access point can be named, so nothing is registered. */
	kind: 'iedname' | 'client' | 'full' | 'fixed' | 'unsettled'
	/** The access point the registration names, when it writes one. */
	apRef?: string
	/** The logical nodes registered (`client`), none otherwise. */
	logicalNodes: readonly Scl.Ref<'LN' | 'LN0'>[]
}
