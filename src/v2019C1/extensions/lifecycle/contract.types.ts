import type {
	ALL_ELEMENTS,
	BOUND_LOGICAL_NODE_TYPES,
	FSD_PLACEABLE_ROOT_TAGS,
	INPUT_PROPOSAL_WORDS,
	NOT_PERMITTED_RULES,
	REFERENCES_BY_NAME,
	SHARED_FUNCTIONS,
	SUPERVISION_POLICIES,
} from './contract.constants'
import type { Scl, Config } from '@/v2019C1/config'
import type { TopologyStructuralTag } from '@/v2019C1/constants'
import type { KeepNameTypesFrom } from '@/v2019C1/extensions/data-model/transaction'
import type { AppliedInstances } from '@/v2019C1/extensions/lifecycle/apply/apply.types'
import type { DecisionPolicy } from '@/v2019C1/extensions/lifecycle/engine/decision-policy.types'
import type { DecisionMap, DiffReport } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { ScopeContainerTag } from '@/v2019C1/extensions/lifecycle/instance/template-scope.types'
import type { ConnectionLandings } from '@/v2019C1/extensions/lifecycle/layers/ied/connection-landings.types'
import type { DecisionMappings } from '@/v2019C1/extensions/lifecycle/mapping/mapping.types'
import type * as Core from '@dialecte/core'

/**
 * Which layer the lifecycle surface operates on: a function (FSD), an application (ASD), a substation template (SSD),
 * or an IED (`ied`, read from an ISD, ICD, IID or SCD file).
 */
export type LifecycleVerb = 'fsd' | 'asd' | 'ssd' | 'ied'

/**
 * The two reconcile modes of the `Update` operation, distinguished by how the
 * SOURCE relates to the TARGET:
 *  - `template` — source is a TEMPLATE; reconcile it onto its EXISTING
 *    instance(s). Match by `templateUuid` (= source `uuid`), stamp lineage on
 *    added elements, rotate provenance. Was `update`.
 *  - `fork` — source is a newer REVISION of the SAME file; reconcile it onto the
 *    prior revision, KEEPING identity. Match by `uuid` (source and target share
 *    it), no re-stamp, no provenance. The single-layer form of an SCD fork.
 */
export type UpdateMode = 'template' | 'fork'

/**
 * Which lifecycle operation the user chose:
 *  - `instantiate` — place a NEW instance of the template (duplicates allowed;
 *    a sibling name collision is resolved). Re-applying the same template yields
 *    another instance, never a silent no-op.
 *  - `copy` — copy a function (a Function or a SubFunction, `fsd`), an Application with the functions it composes (`asd`) or
 *    an IED (`ied`) with its connections, its identifiers renewed and no subscriber, of the document itself or of another
 *    document of the project (`sourceQuery` the source's own query), under the parent
 *    the consumer picked: a uuid of its own on every element, the lineage as copied, the copied LNodes released from their
 *    IED, a name a sibling holds numbered. A function lands as the tag the definition admits under the parent. Another verb,
 *    another root are refused with `OPTION_NOT_AVAILABLE`.
 *  - `template` / `fork` — the two {@link UpdateMode} reconcile modes.
 *
 * Picked explicitly by the consumer (or auto-detected from the source↔target
 * relationship) — it cannot be inferred reliably (a same-version re-upload is a
 * valid duplicate). When none is given, an ICD's IED with no `targetInstance` is `instantiate`, as
 * `query.lifecycle.scenarioOf` answers; any other target is `template`.
 */
export type LifecycleScenario = 'instantiate' | 'copy' | UpdateMode

/** The function an FSD carries: one of {@link FSD_PLACEABLE_ROOT_TAGS}. */
export type FsdFunctionRef = Scl.Ref<(typeof FSD_PLACEABLE_ROOT_TAGS)[number]>

/** A function of a source file the function layer reads: any of the forms a template gives it. */
export type SourceFunctionRef = FsdFunctionRef | Scl.Ref<'SubFunction'>

/**
 * What to reconcile and where — the uniform `{ verb, sourceQuery, ref, anchor }`
 * descriptor shared by `report` (read-only classify) and `apply` (write).
 * Discriminated on `verb` so `ref` narrows to the right element type, and on `scenario`: only a
 * fork takes the previous revision of the file ({@link LifecycleRevisionBase}).
 */
export type LifecycleTarget =
	| (LifecycleVerbTarget & LifecycleRevisionBase)
	| (Extract<LifecycleVerbTarget, { verb: 'ied' }> & IedTemplateBase)

/**
 * An IED updated from a newer version of its device file, given the version of that file it was placed from
 * (`baseQuery`, with `scenario: 'template'`, or a `targetInstance` for an ICD, whose default is otherwise a new IED): the project's IED, that version and the newer one are paired, and an element the newer version
 * dropped or the project deleted is told from one either side changed. Without it the update compares the project
 * with the newer version only.
 */
export type IedTemplateBase = { scenario?: 'template'; baseQuery?: Core.Query<Config> }

/**
 * The previous revision of the file a fork reconciles from (`baseQuery`): an element the project
 * holds that the newer revision lacks is removed only when the previous revision held it — one it
 * never held is the project's own. Without it, every such element is the project's own, kept by
 * default. Another scenario takes none.
 */
export type LifecycleRevisionBase =
	| { scenario?: Exclude<LifecycleScenario, 'fork' | 'copy'>; baseQuery?: never }
	| { scenario: 'copy'; baseQuery?: never }
	| { scenario: 'fork'; baseQuery?: Core.Query<Config> }

/** The verb arm of a {@link LifecycleTarget}. */
export type LifecycleVerbTarget =
	| {
			verb: 'fsd'
			sourceQuery: Core.Query<Config>
			/** The function a copy starts from, read from `sourceQuery`: a Function or a SubFunction, whichever the user copies. */
			// the tags of the function family (`PLACED_FUNCTION_TAGS`), written out for the type
			ref: Scl.Ref<'Function' | 'SubFunction'>
			/** Target parent the copy lands under: the tag it becomes is the one the definition admits there. */
			anchor: Scl.Ref<Scl.ElementsOf>
			scenario: 'copy'
			/** A copy has no scope: it takes no `targetInstance`. */
			targetInstance?: never
	  }
	| {
			verb: 'fsd'
			sourceQuery: Core.Query<Config>
			/** The source (template) function to reconcile. */
			ref: FsdFunctionRef
			/** Target parent the instance lives under / is placed into. */
			anchor: Scl.Ref<Scl.ElementsOf>
			/** Operation to perform. Defaults to `template`. */
			scenario?: LifecycleScenario
			/** Scope of a template update: the instances under a level, or the Function instance a Function or SubFunction is or sits in. Absent = all. */
			targetInstance?: Scl.Ref<ScopeContainerTag | 'Function' | 'SubFunction'>
	  }
	| {
			verb: 'asd'
			sourceQuery: Core.Query<Config>
			/** The source (template) Application to reconcile. */
			ref: Scl.Ref<'Application'>
			/** Target parent the composed functions are placed into. */
			anchor: Scl.Ref<Scl.ElementsOf>
			/** Operation to perform. Defaults to `template`. */
			scenario?: LifecycleScenario
			/** Scope of a template update: the instances under a level, or the Application instance and the functions it composes. Absent = all. */
			targetInstance?: Scl.Ref<ScopeContainerTag | 'Application'>
	  }
	| {
			verb: 'ssd'
			sourceQuery: Core.Query<Config>
			/**
			 * The element of the SSD to act on: a named Substation, VoltageLevel or Bay is the scope; the `TEMPLATE`
			 * scaffolding is walked down to the one unit it holds. Several units at the first named level and the
			 * scaffolding above them named: refused with `SSD_SCOPE_AMBIGUOUS`, listing them, to ask again naming one.
			 */
			ref: Scl.Ref<TopologyStructuralTag>
			/** Target parent the SSD content is placed under (e.g. a project Bay). */
			anchor: Scl.Ref<Scl.ElementsOf>
			/** Operation to perform. Defaults to `template`. */
			scenario?: LifecycleScenario
			/** Scope of a template update: the frames and primaries under (or at) this level. Absent = all. */
			targetInstance?: Scl.Ref<ScopeContainerTag>
			/**
			 * What a first placement does with each IED the template carries whose name another IED of the project holds,
			 * as for an IED placed alone (see {@link IedCollisions}). Default: `number`, the placement stamping the template's
			 * identity.
			 */
			collisions?: IedCollisions
			/**
			 * A copy of a Bay (`scenario: 'copy'`): the IEDs it carries with the Bay, copied as one set. Only the IEDs fully
			 * assigned to the Bay (see `query.lifecycle.boundIeds`) are accepted; absent: none, every LNode of the copy is
			 * released.
			 */
			copiedIeds?: readonly Scl.Ref<'IED'>[]
	  }
	| {
			verb: 'ied'
			sourceQuery: Core.Query<Config>
			/** The IED of the source file to place in the project, or to update the project's from. */
			ref: Scl.Ref<'IED'>
			/** The root of the project (or of the open ISD) the IED is placed under or updated in. */
			anchor: Scl.Ref<'SCL'>
			/**
			 * Operation to perform. When none is given, an ICD's IED follows `query.lifecycle.scenarioOf`:
			 * `instantiate` (a new IED) with no `targetInstance`, `template` with one; any other source is `template`. A
			 * `baseQuery` needs the update named (`template`). `template`: the IED of the project placed from a template ISD or an
			 * ICD is updated from a newer version of it (found by lineage, else started from `targetInstance`, see
			 * `ReportInstance.correlation`), or the IED placed when the project holds none.
			 * `fork`: on an open ISD holding the source IED's uuid (another version of the same file), its IED is updated, its
			 * Communication and its specification with it; into a project, a first placement keeping the file's identity,
			 * refused with `OPTION_NOT_AVAILABLE` when the project already holds the IED or an element of its specification by
			 * uuid. `instantiate`: a new IED, whatever the project holds.
			 */
			scenario?: LifecycleScenario
			/**
			 * The IED of the project a `template` update starts from: required when the project holds several instances of
			 * the source IED; when none carries its lineage, an ICD's update starts from it (a real IED of the file's type
			 * carrying a lineage). Refused when it names no IED the update may start from, with `TARGET_INSTANCE_REQUIRED`.
			 * Not read by a `fork` nor by `instantiate`.
			 */
			targetInstance?: Scl.Ref<'IED'>
			/**
			 * What a first placement does when another IED of the project holds the placed IED's name: `number` gives it the
			 * next free name; `refuse` asks the consumer for one (see {@link IedCollisions}). Default: `number` for a
			 * placement stamping the template's identity, `refuse` for one keeping the file's (a fork).
			 */
			collisions?: IedCollisions
			/**
			 * Where the connections of the placed IED land, by the record id of the source `ConnectedAP`: on a subnetwork the
			 * project holds (`existing`) or one the placement adds (`create`). A connection with no entry lands as the file
			 * has it. The report is made for these: another ones at the apply are refused (`REPORT_TARGET_MISMATCH`, `field:
			 * 'connectionLandings'`).
			 */
			connectionLandings?: ConnectionLandings
			/**
			 * The source `ConnectedAP`s (record ids) of the IED not placed. The report is made for them: others at the apply
			 * are refused (`REPORT_TARGET_MISMATCH`, `field: 'leftOut'`).
			 */
			leftOut?: ReadonlySet<string>
	  }

/**
 * What a first placement of an IED does with a name the project already holds: `number` writes the next free name;
 * `refuse` makes the IED's group wait for a name (`requiresDecision: 'name-taken'`, `needsName` proposing the name
 * numbering would write), and the apply refuses a name the project holds with `IED_NAME_TAKEN`. Under `refuse` the type
 * name `TEMPLATE` asks for a name too (`requiresDecision: 'name-template'`), refused unnamed with `IED_NAME_INVALID`.
 */
export type IedCollisions = 'number' | 'refuse'

/**
 * Whether an LNode bound to an IED takes the type a newer template gives it: `follow` (the type is part of what the
 * template specifies, the implementation does not change it), or `keep` (the project keeps the type it holds, the
 * template's change listed as kept).
 */
export type BoundLogicalNodeTypes = (typeof BOUND_LOGICAL_NODE_TYPES)[number]

/**
 * Whether a reference of the project whose uuids disagree with the template's pairs with it by the names of what both
 * name: `never` (uuids only: such a reference is listed removed and the template's added), or `placeholders` (only
 * where the lineage the project's element carries is one `checkTemplateUuids` flags — a placeholder smeared over
 * elements of several types, or naming an element of another type; each such pairing is listed in
 * `DiffReport.warnings`).
 */
export type ReferencesByName = (typeof REFERENCES_BY_NAME)[number]

/**
 * What a first placement of an application does with a function it composes that the level it lands on already
 * holds with an identical template reference (placed for another application): `clone` (a function of its own, placed
 * beside), or `merge` (it stands on that one: one found is taken, several are the consumer's to choose, none is
 * placed).
 */
export type SharedFunctions = (typeof SHARED_FUNCTIONS)[number]

/**
 * What the consumer resolved, handed to the lifecycle surface as ONE object:
 *  - `decisions` — accept / skip (and edited values) per decision group;
 *  - `mappings` — where a shared source element lands, per source element, when the consumer
 *    chose otherwise than the report resolved;
 *  - `keepNameTypesFrom` — on a type dedup, which side's id/name the surviving type keeps
 *    (forwarded to `importTypes`; default `'target'`, the destination authority);
 *  - `boundLogicalNodeTypes` — whether a bound LNode takes the type the template gives it (default `'follow'`). Read by
 *    `report`: a kept type change is listed as kept; `apply` writes the type changes the report lists;
 *  - `referencesByName` — whether a reference whose uuids disagree pairs by name on a flagged placeholder lineage
 *    (default `'never'`); `report` and `apply` read it alike;
 *  - `sharedFunctions` — whether a first placement of an application merges a function it composes into one another
 *    application placed there (default `'clone'`); `report` and `apply` read it alike;
 *  - `consumerManagedTags` — the element tags the consumer creates on instances and maintains itself (default none).
 *    Read by `report`: an instance element of such a tag known not to be the template's is not listed as the
 *    project's own (`target-only`) — one that may be the template's own, dropped (it carries the template's lineage, or
 *    a uuid in a fork given no previous revision), still is; `apply` writes what the report lists;
 *  - `takeOver` — the values the project keeps that the consumer takes the template's for (see {@link TakeOvers}). Read
 *    by `report`: such a value is listed as a change, its group decided as any; the reconcile writes it given the same
 *    take-overs (`reconcile`'s `takeOver`): `apply` passes them to an IED update, and `tx.lifecycle.update.ied` takes
 *    them as its `takeOver`;
 *  - `notPermitted` — what an IED update given the version it was placed from does with a project edit of a part only the
 *    device's tool may change (see {@link NotPermittedRule}); default `'apply'`;
 *  - `keep` — the not-permitted edits the project keeps against the device file's (see {@link Keeps}), the counterpart
 *    of `takeOver` under `notPermitted: 'decide'`;
 *  - `supervision` — what an update given no version the IED was placed from does with the project's supervision
 *    (LGOS and LSVS logical nodes): `'follow-source'` (default) follows the newer file, `'keep-project'` keeps the
 *    project's (see {@link SupervisionPolicy}). Read by `report` and by `apply` alike; given a version it is ignored;
 *  - `inputProposals` — which of the inputs the report proposes to bind (see {@link InputProposals}); default `'none'`.
 *    Read by `report`: a choice naming an input it does not propose, or an element it does not offer for it, is refused;
 *  - `afterApply` — the consumer's own step, run by `apply` once it wrote (see {@link AfterApplyHook}).
 */
export type Resolution = {
	decisions?: DecisionMap
	mappings?: DecisionMappings
	keepNameTypesFrom?: KeepNameTypesFrom
	boundLogicalNodeTypes?: BoundLogicalNodeTypes
	referencesByName?: ReferencesByName
	sharedFunctions?: SharedFunctions
	consumerManagedTags?: readonly Scl.ElementsOf[]
	takeOver?: TakeOvers
	notPermitted?: NotPermittedRule
	keep?: Keeps
	supervision?: SupervisionPolicy
	inputProposals?: InputProposals
	afterApply?: AfterApplyHook
}

/**
 * What an IED update given no version the IED was placed from does with the project's supervision logical nodes (LGOS,
 * LSVS): follow the newer file's (`'follow-source'`), or keep the project's (`'keep-project'`): an LN the file dropped
 * stays the project's, and the references of a supervision LN the file holds stay the project's.
 */
export type SupervisionPolicy = (typeof SUPERVISION_POLICIES)[number]

/**
 * Which inputs of the IEDs a substation template carries are bound to an element of the project the report proposes
 * (`ReportInstance.inputProposals`): none (`'none'`, the default), every one it proposes (`'all'`), or
 * those the map names, by the template input's record id, each with the candidate chosen. A map naming an input the
 * report does not propose, or an element it does not offer for it, is refused (`INPUT_PROPOSAL_NOT_OFFERED`).
 */
export type InputProposals =
	| (typeof INPUT_PROPOSAL_WORDS)[number]
	| ReadonlyMap<string, Core.AnyRefOrRecord>

/**
 * Values the project keeps that the consumer takes over: the template's value of each is listed and written as any
 * change. Only a value the project may set and keeps (`keptTextChange` with `reason: 'settable-value'`) is offered.
 * `element` is the project's `Val` holding one, or an `IED` or an element inside it: every one below it.
 */
export type TakeOver = { element: Core.AnyRefOrRecord }

/**
 * The values a consumer takes over: every one the update keeps (`'all'`), or those of the elements named. An element
 * naming no value the report keeps below it is refused (`TAKE_OVER_NOT_OFFERED`).
 */
export type TakeOvers = (typeof ALL_ELEMENTS)[number] | readonly TakeOver[]

/**
 * What an IED update given the version it was placed from does with a project edit of a part only the device's tool may
 * change (a device-owned part): `'apply'` (default) writes the device file's value over it and lists the change as not
 * permitted (`notPermitted: true`); `'decide'` keeps the project's edit and lists it, undecided, until the consumer names
 * it in `takeOver` (the device file's is written) or `keep` (the project's stays).
 */
export type NotPermittedRule = (typeof NOT_PERMITTED_RULES)[number]

/**
 * An edit of the project the consumer keeps against the device file's, under `notPermitted: 'decide'`: `element` is the
 * project's `Val`, attribute owner or element, or an `IED` or an element inside it: every item below it.
 */
export type Keep = { element: Core.AnyRefOrRecord }

/**
 * The not-permitted edits a consumer keeps: every one (`'all'`), or those of the elements named. An element naming no
 * undecided edit is refused (`KEEP_NOT_OFFERED`).
 */
export type Keeps = (typeof ALL_ELEMENTS)[number] | readonly Keep[]

/**
 * A consumer's own step after the whole apply, in the same transaction: what it writes is
 * applied, previewed and committed with the rest (a preview run with `doc.prepare` shows it). It
 * receives what the apply placed or reconciled — only the instances it wrote — and decides by
 * itself what to do with them (how to name them, what to wire them to). The engine knows nothing
 * of it; to tell a name apart from a taken one it calls `tx.lifecycle.makeUnique`. Not run when
 * nothing is written (decisions still to take).
 *
 * It runs inside apply's progress plan, as its last phase: a progress plan it opens on `tx.progress` it closes in a
 * `finally`, whether it returns or throws. Left open, it would take apply's last step until apply ends.
 */
export type AfterApplyHook = (
	tx: Scl.Transaction,
	params: { instances: AppliedInstances },
) => Promise<void>

/**
 * `report` inputs: the target, and what the consumer already resolved. The report is
 * re-derived from it, so it shows the consequence of each choice.
 *
 * `decisionPolicy` — how the report's changes are decided (default `'default'`): `'every-change'` leaves no change a
 * default, every group waiting for an explicit decision. The report records it; `apply` enforces the report's.
 */
export type LifecycleReportParams = LifecycleTarget & {
	resolution?: Resolution
	decisionPolicy?: DecisionPolicy
}

/**
 * `apply` inputs: the target plus the `report` produced by `report` (the
 * consumer classifies first, then applies). The report gates what is written.
 *
 * `resolution.decisions`: present -> apply the accepted groups only (a group absent from the map takes its suggested
 * action). Absent -> on the full track the caller has not decided yet (apply writes nothing and returns the report);
 * on the fast track every group takes its suggested action: what the report lists is written, an element the project
 * added is kept.
 */
export type LifecycleApplyParams = LifecycleTarget & {
	report: DiffReport
	resolution?: Resolution
}
