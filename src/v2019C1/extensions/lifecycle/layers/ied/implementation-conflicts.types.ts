import type { Scl } from '@/v2019C1/config'

/** Why what implements an LNode does not satisfy what it specifies. */
export type SpecificationMismatch =
	/**
	 * The class its specified naming keeps (`LNodeSpecNaming@sLnClass`) is not the bound logical node's. None without a
	 * specified naming holding a class.
	 */
	| { kind: 'ln-class'; specified: string; implemented: string }
	/**
	 * A `DOS` / `SDS` / `DAS` names data the type of the logical node implementing it does not hold: by its own mapping
	 * (`mappedLnUuid`, `mappedDoName` / `mappedDaName`), else the one of the `DOS` / `SDS` above it, else its default
	 * (the bound logical node, its name).
	 * `logicalNode` is the one its mapping resolves to, `dataPath` one segment per DO / SDO / DA / BDA, an array element
	 * without its index.
	 */
	| {
			kind: 'data-missing'
			data: Scl.Ref<'DOS' | 'SDS' | 'DAS'>
			logicalNode: Scl.Ref<'LN' | 'LN0'>
			dataPath: readonly string[]
	  }
	/**
	 * A data object (or sub data object) of the specified type is not in the bound logical node's type. The specified
	 * type: the LNode's own `lnType`, else the type of the specification IED's logical node its specified naming names
	 * (`specifiedOn`).
	 */
	| {
			kind: 'type-data-missing'
			lnType: string
			specifiedOn?: Scl.Ref<'LN' | 'LN0'>
			dataPath: readonly string[]
	  }

/** An LNode whose implementation does not satisfy its specification, and why. */
export type SpecificationConflict = {
	lnode: Scl.Ref<'LNode'>
	/**
	 * The logical node the LNode is bound to and the name of its IED, as the project holds them (an update keeps the
	 * id). Absent for an LNode on no IED, checked for its own mapped data only.
	 */
	logicalNode?: Scl.Ref<'LN' | 'LN0'>
	ied?: string
	mismatches: readonly SpecificationMismatch[]
	/**
	 * In a report only: the groups whose changes bring it (the groups retyping or reclassing the logical node each of its
	 * mismatches reads); it holds once every one is accepted. Never empty there.
	 */
	groupIds?: readonly string[]
}

/** What an IED update leaves short of what the project specifies, binding kept: listed, nothing decided. */
export type ImplementationConflicts = {
	/** The LNodes whose implementation no longer satisfies their specification, in document order of the LNode. */
	specifications: readonly SpecificationConflict[]
}
