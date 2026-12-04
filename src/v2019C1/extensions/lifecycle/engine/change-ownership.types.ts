import type { CHANGE_OWNERS, IED_TOOL_RESTRICTIONS } from './change-ownership.constants'

/** The tool a part of an IED belongs to: the IED's own configurator, or the system configurator. */
export type ChangeOwner = (typeof CHANGE_OWNERS)[number]

/** What the IED's own tool may not change in an IED the project configured: why a change is flagged. */
export type IedToolRestriction = (typeof IED_TOOL_RESTRICTIONS)[number]

/**
 * Who owns a change, and what of the IED tool's limits it touches: information only, no decision depends on it.
 * `owners` lists both tools when the change touches parts of each; `iedToolMayNot` is absent when none applies.
 */
export type ChangeOwnership = {
	owners: readonly ChangeOwner[]
	iedToolMayNot?: readonly IedToolRestriction[]
}
