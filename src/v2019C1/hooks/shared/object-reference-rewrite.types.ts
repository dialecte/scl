import type { TypeMember } from '@/v2019C1/extensions/data-model/query/read-value-types.types'
import type { AnyRawRecord } from '@dialecte/core'

/**
 * Names an object reference value may start with, and those it starts with once the element they name is renamed: a
 * logical device (`P1LD0`), a logical node (`P1LD0/Q0XCBR1`), a control block (`P1LD0/LLN0.gcb1`), or the same named
 * from the IED holding the value (`@LD0`, `@LD0/Q0XCBR1`).
 */
export type ObjectReferenceRename = {
	from: string
	to: string
	/**
	 * The id of the only IED whose values it moves: the renamed element's IED for a value naming it from inside (`@`), or
	 * while another IED goes by the same name; absent, it moves the values of every IED.
	 */
	withinIed?: string
}

/** A value an object reference rename may move, with the records above it, outermost first (from its IED down). */
export type ObjectReferenceCandidate = {
	value: AnyRawRecord
	ancestry: readonly AnyRawRecord[]
}

/** A walk down the types of a data instance: the type the next instance names a member of, and the member last named. */
export type MemberWalk = { typeId?: string; member?: TypeMember }
