import type { TargetSought } from './find-targets-by-uuid.types'
import type { FixedIed } from './fixed-ied-writes.types'
import type { Scl } from '@/v2019C1/config'

/** Which part of a received IED a record sits in: one of its LN links, or the addresses of one of its access points. */
export type ReceivedSectionKind = 'ln-link' | 'address'

/**
 * Where a written record sits outside a received IED but in what the IED's project fixes: the received IED, the LNode
 * or ConnectedAP holding the record (the record itself included), as the reader stands, and which of the two it is.
 */
export type ReceivedSection = {
	ied: FixedIed
	kind: ReceivedSectionKind
	root: Scl.RawRecord<Scl.ElementsOf>
}

/** The LNode or ConnectedAP holding a written record, found in the batch or above it. */
export type SectionRootOf = ReadonlyMap<string, Scl.RawRecord<Scl.ElementsOf>>

/** A uuid an LNode or ConnectedAP names its IED's element by, to look up: with the id of that LNode or ConnectedAP. */
export type SoughtBinding = TargetSought & { root: string }

/** A placement climbing to its LNode or ConnectedAP: its key and the record it stands at. */
export type SectionClimb = { key: string; at: Scl.RawRecord<Scl.ElementsOf> }

/** A placement's next level: its parent, held by the operations, or else to read by its id. */
export type SectionClimbStep = {
	key: string
	at: Scl.RawRecord<Scl.ElementsOf> | undefined
	parentId: string
}

/** What one level of the climb gives: the roots found by placement, the placements going on, the parents to read. */
export type SectionClimbLevel = {
	found: Map<string, Scl.RawRecord<Scl.ElementsOf>>
	next: SectionClimbStep[]
	unread: Map<string, Scl.Ref<Scl.ElementsOf>>
}

/** The received IEDs the LNodes and ConnectedAPs name by name, and the uuids the others name, to look up. */
export type SectionOwnersByName = { owners: Map<string, FixedIed>; sought: SoughtBinding[] }

/** A logical node or access point of a received IED, as its uuid names it: its tag and its IED. */
export type ReceivedUuidTarget = { ied: FixedIed; tagName: string }
