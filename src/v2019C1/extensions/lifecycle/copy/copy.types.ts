import type { BayCopyScope } from './plan-bay-copy.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { TopologyStructuralTag } from '@/v2019C1/constants'
import type { KeyTaken } from '@/v2019C1/extensions/lifecycle/constraints/judge-key-taken.types'
import type { LifecycleTarget, Resolution } from '@/v2019C1/extensions/lifecycle/contract.types'
import type {
	DecisionGroup,
	DecisionMap,
	DiffReport,
	ReportedElement,
	ReportWarning,
} from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type {
	ProcessReferenceFamily,
	ReferencePlan,
} from '@/v2019C1/extensions/lifecycle/layers/reference-closure/reference-closure.types'
import type {
	LandingOf,
	LevelLandings,
	SourceLevel,
} from '@/v2019C1/extensions/lifecycle/layers/topology'
import type { DecisionMappings } from '@/v2019C1/extensions/lifecycle/mapping/mapping.types'
import type { CommitRefusal } from '@/v2019C1/hooks/before-commit/commit-plan.types'
import type * as Core from '@dialecte/core'
import type { AnyRawRecord, AnyTreeRecord } from '@dialecte/core'

/** What a copy reads: the document it is pasted into, or another document of the project. */
export type CopySource = 'same-document' | 'other-document'

/**
 * What a copy writes on one copied element, named by its source element (the copy has no id before it is written), as a
 * difference from the element as the source holds it: the attributes whose value changes, with the value written
 * (`written`), and the attributes the element holds that go (`removed`, sorted by name). An attribute left at its value
 * (an LNode's `lnClass` its specification gives already) is in neither.
 */
export type CopyWrite = {
	element: ReportedElement
	written: Readonly<Record<string, string>>
	removed: readonly string[]
}

/**
 * A copied LNode released from the IED that does not travel with the copy: the LNode itself (unassigned, its naming as
 * its `LNodeSpecNaming` gives it, `lnUuid` removed) when it was bound, its `LNodeSpecNaming` (`sIedName` removed, the
 * logical device kept) when it names a specification IED, and the references of its implementation it holds (each
 * pair's path, uuid and companions removed together).
 */
export type CopyUnbind = {
	lnode: CopyWrite
	specNaming?: CopyWrite
	references: readonly CopyWrite[]
}

export type PlanCopyUnbindsParams = {
	/** The source trees the copy is made of, as the source holds them: the copied root, or the Application and its functions. */
	trees: readonly AnyTreeRecord[]
	/**
	 * The IEDs (by name, as the LNodes name them) that travel with the copy: an LNode bound to one of them, or specified on
	 * one, is left bound (the apply repoints it to the IED's copy). Absent: none travels, every bound LNode is released.
	 */
	travellingIeds?: ReadonlySet<string>
}

export type WriteCopyUnbindsParams = {
	unbinds: readonly CopyUnbind[]
	/** The clone mappings of the copy: each source element named by the plan to the copy written of it. */
	cloneMappings: readonly Scl.CloneMapping[]
}

export type ListCopyRefusalsParams = {
	/** The document the copy is pasted into: what the reach of a behaviour variable is read from. */
	query: Core.Query<Config>
	/**
	 * The document the copy reads: where its satellites sit and what its inputs and outputs name. Default: the document it
	 * is pasted into (a copy inside one document).
	 */
	sourceQuery?: Core.Query<Config>
	/** The source trees the copy is made of, as the source holds them. */
	trees: readonly AnyTreeRecord[]
	/** The unbind plan of the copy: what it clears is no refusal. */
	unbinds: readonly CopyUnbind[]
	/** The parent the copy is pasted under: a behaviour variable's reach is read from there. */
	anchor: Scl.Ref<Scl.ElementsOf>
	/** Where a satellite held by a source level lands, when the copy lands by its rows: its reach is read from there. */
	landingOf?: LandingOf
}

export type AssertCopyFitsParams = {
	/** The document the copy is pasted into. */
	query: Core.Query<Config>
	/** The target of the copy, as `report` and `apply` take it (the apply's with the report it applies). */
	target: LifecycleTarget & { resolution?: Resolution; report?: DiffReport }
}

/** What `assertRootOutsideCopy` reads of a placement outside a copy: its verb and the element it starts from. */
export type RootOutsideCopyParams = {
	verb: string
	ref: { tagName: string }
}

export type AssertNoFunctionLeftOutParams = {
	/** The functions the copy places beside its root, composed by what it copies: none may be left out. */
	functionRefs: readonly Scl.Ref<Scl.ElementsOf>[]
	/** The report of the copy: its groups are what the decisions leave out. */
	report: DiffReport
	decisions: DecisionMap | undefined
	/** The operation, named by the refusal. */
	operation: string
}

/** A record a copy is made of, as the copy writes it, with the tree of the copy it belongs to. */
export type CopiedRecord = { record: AnyRawRecord; root: AnyTreeRecord }

export type DescribeCopyParams = {
	/** The copy reported: an fsd, asd or ssd (a Bay) target whose scenario is `copy`. */
	target: Extract<LifecycleTarget, { verb: 'fsd' | 'asd' | 'ssd' }>
	/** The report of the copy, told what it copies besides what it places. */
	report: DiffReport
	/** What the copy reads: the document it is pasted into, or another one. */
	copySource: CopySource
	/** What the copy of a Bay is made of, read once by the fit check. */
	bayCopyScope?: BayCopyScope
}

/** What a copy's report tells besides what it places: see `describeCopy`. */
export type CopyDescription = {
	unbinds: CopyUnbind[]
	refusals: CommitRefusal[]
	/** The key taken where each root lands, by the id of the group placing it. */
	keysTaken: ReadonlyMap<string, KeyTaken>
	/** One group per family of the references the copy carries out of what it copies: see `describeReferenceGroups`. */
	referenceGroups: DecisionGroup[]
	/** The references naming nothing in the document a copy from another document drops with no choice. */
	droppedReferences: ReportWarning[]
	/** The record ids of the references the copy judges (its groups and dropped ones): none is also `reference-not-placed`. */
	judgedReferences: ReadonlySet<string>
}

export type ResolveCopyLandingParams = {
	/** The document the copy is written in. */
	tx: Core.Transaction<Config>
	/** The document the copy reads: the same document, as committed. */
	sourceQuery: Core.Query<Config>
	/** The Application the copy places. */
	applicationRef: Scl.Ref<'Application'>
	/** The functions that travel with it: with the Application, what the levels in the source (its rows) are read from. */
	functionRefs: readonly Scl.Ref<Scl.ElementsOf>[]
	/** The level the consumer pasted the copy under. */
	anchor: Scl.Ref<TopologyStructuralTag>
	/** The consumer's choices for the rows, by source level record id. */
	decisionMappings?: DecisionMappings
	/** The operation, named by a refusal. */
	operation: string
}

/**
 * Where a copy lands: the copied root under `placeUnder` (the anchor); each function where the row of its source level
 * says (`functionLandings`, by source record id; one absent lands under the anchor); any other element of the source
 * (a satellite) by `landingOf` its ancestors.
 */
export type CopyLanding = {
	placeUnder: Scl.Ref<TopologyStructuralTag>
	landingOf: LandingOf
	functionLandings: ReadonlyMap<string, Scl.Ref<TopologyStructuralTag>>
}

export type PlanCopyReferencesParams = {
	/** The roots the copy places, read in the document the copy reads (`sourceQuery`). */
	roots: readonly Scl.Ref<Scl.ElementsOf>[]
	/** The document the copy reads. */
	sourceQuery: Core.Query<Config>
	/** The document the copy is pasted into: where a reference is classified as naming an element or nothing. */
	destinationQuery: Core.Query<Config>
	/** What the copy reads: inside one document a reference naming nothing stays as written, from another it is dropped. */
	copySource: CopySource
	/** The families whose references naming what the document holds outside the copy are dropped. Default: none. */
	dropped?: ReadonlySet<ProcessReferenceFamily>
}

export type WriteCopyReferencesParams = {
	plan: ReferencePlan
	/** The clone mappings of the copy: each source element named by the plan to the copy written of it. */
	cloneMappings: readonly Scl.CloneMapping[]
}

/** What a copy's reference plan removed: the source ids whose copy is gone, and those of what that copy held. */
export type WriteCopyReferencesResult = { removed: ReadonlySet<string> }

export type MapFunctionLandingsParams = {
	/** The levels the copied functions sit on in the source, each with the functions it holds. */
	sourceLevels: readonly SourceLevel[]
	/** Where each source level lands, as its row says. */
	landings: LevelLandings
}

export type CopyMappingScopeParams = {
	/** The record ids of the copied roots. */
	rootIds: Iterable<string>
	/** The parent the consumer pasted the copy under. */
	anchor: Scl.Ref<Scl.ElementsOf>
	/** Where each copied function lands when its level has a row, by its record id. */
	functionLandings?: ReadonlyMap<string, Scl.Ref<Scl.ElementsOf>>
}

/**
 * The ssd target of a copy of a Bay, narrowed: the contract keeps its ssd arm wide (a Bay, a level or a Substation, any
 * scenario), `isBayCopyInput` tells this one apart at the copy router.
 */
export type BayCopyInput = Extract<LifecycleTarget, { verb: 'ssd' }> & {
	scenario: 'copy'
	ref: Scl.Ref<'Bay'>
}
