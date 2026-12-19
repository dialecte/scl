import type {
	PROCESS_REFERENCE_FAMILY_NAMES,
	REFERENCE_ACTIONS,
	REFERENCE_CLASSES,
	REFERENCE_FAMILIES,
	REFERENCE_HOLDER_TAGS,
} from './reference-closure.constants'
import type { Config, Scl } from '@/v2019C1/config'
import type { ExtractWarning } from '@/v2019C1/extensions/lifecycle/extract/transaction/extract.types'
import type {
	RecordEdit,
	ReferencePair,
} from '@/v2019C1/extensions/lifecycle/layers/ied/ied-process.types'
import type * as Core from '@dialecte/core'

/**
 * An IED that travels with the file or the copy: with its whole subtree (`'whole'`: its references are classified and cut),
 * or cut to an interface by the closure (`'interface'`: it counts as inside, its own references are left out by the closure,
 * never read here); an interface root names the uuids and the control blocks it keeps.
 */
export type ClosureRoot =
	| {
			/** An IED, or any element whose process references are classified (a copied Function or Application). */
			ref: Scl.Ref<Scl.ElementsOf>
			depth: 'whole'
	  }
	| {
			ref: Scl.Ref<'IED'>
			depth: 'interface'
			/** The uuids of the logical nodes and control blocks it keeps. */
			uuids: ReadonlySet<string>
			/** The control blocks it keeps (record ids): a supervision of one is inside. */
			controlBlocks: ReadonlySet<string>
	  }

/** Where a reference's target is: in the closure, outside it but in the destination, or nowhere the result lands. */
export type ReferenceClass = (typeof REFERENCE_CLASSES)[number]

/** The kind of reference, read from what holds it. */
export type ReferenceFamily = (typeof REFERENCE_FAMILIES)[number]

/**
 * What is done with a reference: written as it is (`'keep'`), written and listed (`'keep-listed'`), an input or output
 * written with its source names and without their uuids, and listed (`'keep-names'`), reduced to the only form a
 * system tool may write (`'reduce'`: an input without internal address left out, any other input or output written without
 * its source, an output holding nothing but its signal left out, a supervision written with its reference cleared), or its holder left out (`'remove'`: never an input with an internal address, never an output).
 */
export type ReferenceAction = (typeof REFERENCE_ACTIONS)[number]

/** The action per family and class a caller asks for; the standard's limits still apply (see `planReferences`). */
export type ReferencePolicy = Readonly<
	Record<ReferenceFamily, Readonly<Record<ReferenceClass, ReferenceAction>>> & {
		input: { readonly unbound?: UnboundInputAction }
	}
>

/** What a cut does with an input naming nothing and holding no internal address: kept (the default), or left out. */
export type UnboundInputAction = 'keep' | 'remove'

/** One reference a written record makes, classified before any action. */
export type ClassifiedReference = {
	holder: Scl.Ref<Scl.ElementsOf>
	family: ReferenceFamily | ProcessReferenceFamily
	direction: 'outgoing' | 'incoming'
	/** `'unbound'`: an input naming nothing, which only a policy asking for it classifies. */
	class: ReferenceClass | 'unbound'
	/** The IED the reference names, when it names one by name. */
	iedName?: string
	/** The reference value a supervision holds, for a supervision. */
	reference?: string
	/** The element a process reference names, when the destination holds it. */
	target?: Scl.Ref<Scl.ElementsOf>
	action: ReferenceAction
}

/** What `planReferences` reads. */
export type PlanReferencesParams = {
	roots: readonly ClosureRoot[]
	sourceQuery: Core.Query<Config>
	/** Where `present` is judged: the document the result lands in (an export's empty target, a copy's destination). */
	destinationQuery: Core.Query<Config>
	/** The action per IED family and class: needed with IED roots, unread without. */
	policy?: ReferencePolicy
	/** The action per process family and class: classified and acted on only when given (a copy's roots). */
	processPolicy?: ProcessReferencePolicy
}

/** What a reference cut decides: the classes, the records left out, the attribute edits and what it says. */
export type ReferencePlan = {
	references: readonly ClassifiedReference[]
	leaveOut: ReadonlySet<string>
	edits: readonly RecordEdit[]
	warnings: readonly ExtractWarning[]
}

/** The records of an IED a cut reads, by tag. */
export type HolderRecords = {
	readonly [Tag in (typeof REFERENCE_HOLDER_TAGS)[number]]: readonly Scl.RawRecord<Tag>[]
}

/** What the classifier knows of where a reference may land. */
export type Landing = {
	/** The names of the IEDs the closure holds. */
	insideIeds: ReadonlySet<string>
	/** The names of the IEDs of the destination outside the closure. */
	presentIeds: ReadonlySet<string>
	/** The uuids of the logical nodes and control blocks the closure holds. */
	insideUuids: ReadonlySet<string>
	/** The uuids of the logical nodes and control blocks of the destination outside the closure. */
	presentUuids: ReadonlySet<string>
}

/** One decision of the cut, before it becomes edits, left-out records and warnings. */
export type Decision = ClassifiedReference & {
	record: Core.AnyRawRecord
	/** The `Val` holding the reference text, for a supervision: what a reduction clears. */
	valueRecord?: Core.AnyRawRecord
}

/** A kind of process reference a copy reads: one pair of the reference-pair registry, see `PROCESS_REFERENCE_FAMILIES`. */
export type ProcessReferenceFamily = (typeof PROCESS_REFERENCE_FAMILY_NAMES)[number]

/**
 * What a process family is: the holder its pair is read from, the uuid attribute of the pair, and the shape its holders
 * take when dropped. `holder` is only the seed the registry read starts from: every element holding the pair is in
 * `holders`.
 */
export type ProcessReferenceFamilyRow = {
	holder: Scl.ElementsOf
	/** Every element of the registry holding the same pair as `holder`, but those a pair set aside: read, never listed. */
	holders: readonly Scl.ElementsOf[]
	uuidAttribute: string
	/** Dropped: the pair cleared and the holder kept (`'reduce'`), or the holder left out (`'remove'`). */
	drop: 'reduce' | 'remove'
}

/** A registry pair no process family groups, and why. */
export type ProcessPairNotGrouped = { holder: string; uuidAttribute: string; reason: string }

/** The action per process family and class: kept as written, or dropped in its family's shape. */
export type ProcessReferencePolicy = Readonly<
	Record<ProcessReferenceFamily, Readonly<Record<ReferenceClass, 'keep' | 'drop'>>>
>

/** A holder of a process family, its pair, and the uuid it names. */
export type ProcessHolder = {
	record: Core.AnyRawRecord
	family: ProcessReferenceFamily
	pair: ReferencePair
	uuid: string
}

/** A process family and its registry pair, as the holder tag reads them. */
export type ProcessFamilyPair = { family: ProcessReferenceFamily; pair: ReferencePair }

/** What one decision of a cut adds to its plan: the records it leaves out, the attribute edits, what it says. */
export type PlanContribution = {
	leaveOut: readonly string[]
	edits: readonly RecordEdit[]
	warnings: readonly ExtractWarning[]
}

/** What a reference kept by its names loses: the record and its family. */
export type ClearedSourceReferencesParams = {
	record: Core.AnyRawRecord
	family: 'input' | 'output'
}
