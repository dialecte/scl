import type { Scl } from '@/v2019C1/config'

/**
 * What a Bay copy is made of, read once from the source for the fit check, the report and the apply: the Bay exactly (a Bay
 * linked to it by a terminal is an outside reference, never a second Bay to copy), what it holds, and the functions its
 * Applications compose outside it.
 */
export type BayCopyScope = {
	bayRef: Scl.Ref<'Bay'>
	/** The Applications under the Bay: placed with their composed functions, as the asd copy places them. */
	applications: readonly Scl.Ref<'Application'>[]
	/** The Functions under the Bay, composed by an Application or not. */
	heldFunctionRefs: readonly Scl.Ref<'Function'>[]
	/** Every Function the Applications compose, inside the Bay or outside it, each once. */
	composedFunctionRefs: readonly Scl.Ref<'Function'>[]
	/** The functions an Application of the Bay composes that sit outside it: copied too, each where its level's row lands it. */
	outsideFunctionRefs: readonly Scl.Ref<'Function'>[]
	/** The references the Bay holds to categories and roles (record ids): written with the Bay, they name no row. */
	writtenWithBayIds: ReadonlySet<string>
	/** The roles an Application of the Bay names (record ids): the only roles the copy creates when the target holds none. */
	applicationRoleIds: ReadonlySet<string>
	/** The IEDs the copy carries with the Bay, as the consumer named them, each checked fully assigned to the Bay, in the order named. */
	copiedIeds: readonly { ref: Scl.Ref<'IED'>; name: string }[]
}
