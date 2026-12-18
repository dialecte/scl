import type { Config, Scl } from '@/v2019C1/config'
import type {
	RemovalBase,
	UnmatchedClass,
} from '@/v2019C1/extensions/lifecycle/engine/removal-base.types'
import type { MatchKey } from '@/v2019C1/extensions/lifecycle/scenario-policy.types'
import type { RedirectMapping } from '@/v2019C1/extensions/reference/transaction/apply-uuid-remap.types'
import type * as Core from '@dialecte/core'
import type { AnyRefOrRecord, AnyTrackedRecord, AnyTreeRecord } from '@dialecte/core'

/** A read surface shared by the report (Query) and the apply (Transaction). */
export type MappingReader = Core.Query<Config> | Core.Transaction<Config>

/**
 * How a shared element of the project is recognised as the one a source element stands for.
 * Declared by the layer that owns the element.
 */
export type MappingPolicy = {
	tagName: Scl.ElementsOf
	/** The attribute a source element and a project element share when they are the same thing. */
	key: 'name'
}

/**
 * Why a source element was mapped the way it was:
 *  - `decision` — the consumer chose;
 *  - `lineage` — the project already holds the element standing for it: the one this instance was
 *    given by an earlier placement, or the one element created from it;
 *  - `name` — exactly one project element shares its key;
 *  - `anchor` — a level of the project the consumer started from;
 *  - `only` — the only such level there is, below the one above;
 *  - `none` — nothing to map onto, it is created.
 */
export type MappingReason = 'decision' | 'lineage' | 'name' | 'anchor' | 'only' | 'none'

/** Where a shared source element lands in the project. */
export type ResolvedMapping = {
	/** The project element the source element maps onto. Absent: a new element is created. */
	existing?: AnyTrackedRecord
	reason: MappingReason
	/**
	 * Nothing was picked although something qualified: several project elements qualified equally,
	 * or the instance being updated holds an element that could stand for this one and nothing
	 * tells whether it does.
	 */
	ambiguous: boolean
	/**
	 * Not the consumer's to change: the instance being updated already carries this mapping, or a copy landing inside the
	 * level holding the element reuses it (`ResolveMappingParams.copy`).
	 */
	locked: boolean
	/**
	 * The element mapped onto is the project's own (it does not carry the source element's lineage):
	 * it only receives what the source element contributes below it.
	 */
	projectOwned: boolean
	/**
	 * Nothing is decided: several project elements qualify, or the instance holds an element that
	 * could stand for this one, and where it lands is the consumer's to choose. Nothing is written
	 * until it chose.
	 */
	undecided: boolean
}

/** Where each shared source element of one instance lands, by the record id of the source element. */
export type ResolvedMappings = ReadonlyMap<string, ResolvedMapping>

export type ResolveMappingParams = {
	sourceQuery: Core.Query<Config>
	sourceRef: Scl.Ref<Scl.ElementsOf>
	policy: MappingPolicy
	/** The consumer's choice for this source element, when it made one. */
	decision?: DecisionMapping
	/** How a project element carries the uuid of the source element it was created from. */
	matchKey?: MatchKey
	/**
	 * Where the levels of the template land on elements the project holds, by source uuid: an element of the same name
	 * is looked for only in the element its own level lands on. Its level created, none is found by name.
	 */
	landings: readonly RedirectMapping[]
	/** A copy inside the document it reads: see {@link CopyMappingScope}. */
	copy?: CopyMappingScope
}

/**
 * Where a copy inside one document lands, for the shared elements it reuses: an element outside what it copies, held by
 * a level every landing sits in (or is), is the copy's own, not the consumer's to change.
 */
export type CopyMappingScope = {
	/** The record ids of the copied roots: a shared element inside one is copied with it, never reused. */
	rootIds: ReadonlySet<string>
	/** The record ids of the parents the copied roots land under. */
	landingIds: readonly string[]
	/**
	 * The same parents, as refs, when the copy knows them: what holds them is then read from their ancestors, not from
	 * all a holding level holds.
	 */
	landings?: readonly Scl.Ref<Scl.ElementsOf>[]
}

export type ResolveSatelliteMappingsParams = {
	sourceQuery: Core.Query<Config>
	/** The source elements carried with the source primary. */
	satelliteRefs: readonly Scl.Ref<Scl.ElementsOf>[]
	/** The project elements carried with the instance being updated — none on a first placement. */
	instanceSatelliteRefs?: readonly Scl.Ref<Scl.ElementsOf>[]
	/** The consumer's choices, by source record id. */
	decisionMappings?: DecisionMappings
	matchKey?: MatchKey
	/** Where the levels of the template land on elements the project holds: see `ResolveMappingParams.landings`. */
	landings: readonly RedirectMapping[]
	/** A copy inside the document it reads: see `ResolveMappingParams.copy`. */
	copy?: CopyMappingScope
	/** See `PairInstanceSatellitesParams.sourceReads`. */
	sourceReads?: SourcePairingReads
	/** See `PairInstanceSatellitesParams.pairsTheOnlyLeft`. */
	pairsTheOnlyLeft?: boolean
}

export type ResolveSatelliteRemovalsParams = {
	sourceQuery: Core.Query<Config>
	/** The instance being updated. */
	instancePrimaryRef: AnyRefOrRecord
	/** The project elements carried with the instance, as they were before the update. */
	instanceSatelliteRefs: readonly Scl.Ref<Scl.ElementsOf>[]
	/** Where the source satellites of the template land for this instance. */
	resolvedMappings: ResolvedMappings
	/** What tells a satellite the source dropped from one the project added: see `classifyUnmatched`. */
	removalBase: RemovalBase
	matchKey: MatchKey
}

/**
 * A satellite of the instance the template no longer brings anything for, and what goes of it: the whole element when
 * it was made from the template and nothing outside the instance names it, else what the instance gave it.
 */
export type SatelliteRemoval = {
	satellite: AnyTreeRecord
	/** How the element the source no longer holds reads: dropped by the template, or the project's own. */
	change: Exclude<UnmatchedClass, 'still-held'>
	/** The element goes whole; else only its `contributions`. */
	whole: boolean
	/** The references below it pointing into the instance: what the instance gave it. */
	contributions: AnyTreeRecord[]
}

/** A reference to a stored element: its record id is known. */
export type StoredRef = Scl.Ref<Scl.ElementsOf> & { id: string }

/**
 * A source satellite and the mapping policy its tag declares: a shared element; without one, an element each instance
 * holds its own of.
 */
export type SourceSatellite = { ref: StoredRef; policy?: MappingPolicy }

/** Whether a project element can be the one a source satellite stands for. */
export type Qualifies = (params: {
	source: SourceSatellite
	instanceRef: StoredRef
}) => Promise<boolean>

/** One kind of evidence an instance's element stands for a source satellite, and whether it is read for shared elements only. */
export type PairingStep = {
	qualifies: Qualifies
	projectOwned: boolean
	sharedOnly: boolean
	/** The step compares the references the project elements hold: their subtrees are read for it, once. */
	readsTrees?: boolean
}

/**
 * What the pairing read of the source elements, kept to read it once for several instances paired with the same
 * source elements: the source holds still while they are.
 */
export type SourcePairingReads = {
	attributes: Map<string, Promise<string | undefined>>
	identities: Map<string, Promise<ReadonlySet<string>>>
}

export type PairInstanceSatellitesParams = {
	/** Pair the only source element left with the only project element left (default true): the last step. */
	pairsTheOnlyLeft?: boolean
	/** The reads of the source elements an earlier pairing of the same elements made. */
	sourceReads?: SourcePairingReads
	sourceQuery: Core.Query<Config>
	sourceSatellites: readonly SourceSatellite[]
	instanceSatelliteRefs: readonly StoredRef[]
	matchKey: MatchKey
}

/** A project element an instance already holds for a shared source element. */
export type InstanceSatellitePair = {
	existing: AnyTrackedRecord
	projectOwned: boolean
}

export type InstanceSatellitePairing = {
	/** The project element the instance holds for each shared source element, by source record id. */
	pairs: ReadonlyMap<string, InstanceSatellitePair>
	/**
	 * Record ids of the source elements left unpaired although the instance holds elements that
	 * could stand for them: nothing tells which.
	 */
	undecidedSourceIds: ReadonlySet<string>
}

/** A project element a shared source element may be mapped onto. */
export type MappingCandidate = {
	ref: Scl.Ref<Scl.ElementsOf>
	title: string
	/** Where the element sits in the project. */
	path: string
}

/**
 * What one pass over a report shares between the elements it describes: the candidates already
 * listed, by tag and anchor — every shared element of a kind is offered the same project elements.
 */
export type ReportPass = {
	candidates: Map<string, MappingCandidate[]>
}

/** Where one shared source element lands: an element of the project, or a new one. */
export type DecisionMapping = { existing: Scl.Ref<Scl.ElementsOf> } | { create: { name?: string } }

/** The consumer's choices, keyed by the record id of the source element. */
export type DecisionMappings = ReadonlyMap<string, DecisionMapping>

/**
 * What a mapping is about: a structural `level` of the template (where its content is placed), a
 * `shared` element the project holds once and the template refers to, or a `match`: an element a newer
 * template adds under an instance that the project already holds by name, offered to be paired with it.
 */
export type MappingKind = 'level' | 'shared' | 'match'

/** What the report says about one source element that lands on an element of the project. */
export type ReportMapping = {
	/**
	 * The key of a choice made for it: the record id of the source element — or, for a mapping
	 * decided for one element of the project (`placedFor`), that element's id and the source
	 * element's (`<placedFor id>::<source id>`).
	 */
	id: string
	/** Record id of the source element, when `id` is scoped to `placedFor`. */
	sourceId?: string
	/**
	 * The element of the project this mapping is decided for, when the report lists it once per
	 * such element (a function an application gained, for one instance of the application).
	 */
	placedFor?: AnyRefOrRecord
	tagName: string
	kind: MappingKind
	/**
	 * Where it lands. Absent: nothing is decided — several elements qualify and none is picked for
	 * the consumer, or it follows from a mapping that is not decided yet. The report then asks for
	 * a decision and `apply` refuses until the consumer chose.
	 */
	mapping?: DecisionMapping
	/**
	 * Set when it lands on an element the project owns — reused, not an instance of the source
	 * element: that element keeps its own attributes and only gains what the source contributes.
	 */
	projectOwned?: true
	/**
	 * For an element to create: the path of the element it is created under — an element of the
	 * project, or one this placement creates too.
	 */
	parentPath?: string
	reason: MappingReason
	/**
	 * Nothing was picked although something qualified: several project elements qualified equally
	 * (`reason` tells how) or — with the reason `none` — the instance being updated holds an element
	 * that could stand for this one and nothing tells whether it does. The mapping is then left
	 * undecided until the consumer chose.
	 */
	ambiguous: boolean
	/**
	 * Shown, not the consumer's to change: the instance being updated already carries this mapping, or a copy landing
	 * inside the level holding the element reuses it.
	 */
	locked: boolean
	/**
	 * Whether the consumer may decide `{ create }` for it: the apply refuses a creation it does not offer, as it does for a
	 * locked mapping and for what a copy never creates (a role of a copied function, a level of a copied application). A
	 * role row of a function copy can read `mapping: { create }` with `canCreate: false`: nothing is created and the
	 * function joins none.
	 */
	canCreate: boolean
	/**
	 * Every project element this source element could be mapped onto — for a locked mapping, the one
	 * it is mapped onto.
	 */
	candidates: MappingCandidate[]
	/**
	 * The id of the mapping this one depends on — the level above, for a structural level: what it
	 * can be mapped onto follows from where that one lands.
	 */
	dependsOn?: string
	/**
	 * The element this source element became in the APPLIED document, filled by `apply` on the
	 * report it returns (undefined on a pure `report`): the element created for it, or the one it is
	 * mapped onto. Lets a consumer show an element created for a mapping as new.
	 */
	appliedRef?: AnyRefOrRecord
}
