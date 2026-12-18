import type { EditableAttribute, IdentityCollision } from '../constraints'
import type { DECISION_ACTIONS } from '../contract.constants'
import type { IedCollisions, LifecycleScenario, LifecycleVerb } from '../contract.types'
import type { OffLevel } from '../layers/topology/resolve-primary-placement.types'
import type { ReportMapping } from '../mapping/mapping.types'
import type { BasePairing } from './base-pairing.types'
import type { ChangeOwnership } from './change-ownership.types'
import type { ReferenceOutsideScope } from './contribution-scope.types'
import type { DecisionPolicy } from './decision-policy.types'
import type { KeyPairings } from './pair-by-key.types'
import type { RemovalBase } from './removal-base.types'
import type { SupervisionFinding, SupervisionRefusal } from './supervision-admission.types'
import type { ValueOwnership } from './value-ownership.types'
import type { Scl } from '@/v2019C1/config'
import type { KeyTaken } from '@/v2019C1/extensions/lifecycle/constraints/judge-key-taken.types'
import type { CopyUnbind } from '@/v2019C1/extensions/lifecycle/copy/copy.types'
import type { RevisionRefusal } from '@/v2019C1/extensions/lifecycle/layers/ied/conf-rev.types'
import type { IedOwnershipTaken } from '@/v2019C1/extensions/lifecycle/layers/ied/ied-ownership.types'
import type { ImplementationConflicts } from '@/v2019C1/extensions/lifecycle/layers/ied/implementation-conflicts.types'
import type { MinRequestedScdNotMet } from '@/v2019C1/extensions/lifecycle/layers/ied/min-requested-scd-not-met.types'
import type { PlacementCutWarning } from '@/v2019C1/extensions/lifecycle/layers/ied/placement-references.types'
import type {
	IedChangesNotApplied,
	IedNotInInstance,
} from '@/v2019C1/extensions/lifecycle/layers/ied/ssd-ied-instances.types'
import type { ProcessReferenceFamily } from '@/v2019C1/extensions/lifecycle/layers/reference-closure/reference-closure.types'
import type {
	SclFileReferenceValues,
	SclFileType,
} from '@/v2019C1/extensions/reference/transaction'
import type { CommitRefusal } from '@/v2019C1/hooks/before-commit/commit-plan.types'
import type { GuardedIedReason } from '@/v2019C1/hooks/shared/fixed-ied-writes.types'
import type { AnyRawRecord } from '@dialecte/core'
import type { AnyRefOrRecord, AnyTreeRecord } from '@dialecte/core'

/** How a diffed element changed between the (updated) template and the instance. */
// `target-only` = an instance element with NO source lineage (author-added after
// instantiation). It is preserved by default and only removed on explicit accept.
export type DiffChange = 'added' | 'removed' | 'modified' | 'moved' | 'unchanged' | 'target-only'

export type AttributeChange = {
	name: string
	before?: string
	after?: string
	/** The version of the device file the IED was placed from held this value (given the base, a not-permitted edit). */
	base?: string
	/** The change undoes the project's edit of a part only the device's tool may change (`Resolution.notPermitted`). */
	notPermitted?: true
}

/** A field naming an IED's device, as the IED of the project holds it and as the file's IED does. */
export type DeviceIdentityChange = { before?: string; after?: string }

/**
 * Why an update keeps the project's value of an attribute the template changes.
 * - `bound-logical-node`: the LNode is bound to a logical node of an IED and the consumer keeps the type of such an
 *   LNode (`resolution.boundLogicalNodeTypes: 'keep'`); by default its type follows the template's, as it is part of
 *   what the LNode was specified with.
 * - `instance-configuration`: the instance configures it where it sits (a behaviour description's file, a variable's
 *   value); a template update does not overwrite it.
 * - `project-change`: given the version the IED was placed from, only the project changed it: the newer version left it
 *   as that version had it.
 * - `changed-on-both-sides`: given that version, the project and the newer version changed it differently: it waits for
 *   `takeOver` or `keep` (`undecided`).
 */
export type KeptAttributeReason =
	| 'bound-logical-node'
	| 'instance-configuration'
	| 'conf-rev-only-rises'
	| 'settable-value'
	| 'data-flow'
	| 'system-setting'
	| 'parameters-unchanged'
	| 'revision-only-rises'
	| 'revision-not-raised'
	| 'supervision'
	| 'not-permitted'
	| 'project-change'
	| 'changed-on-both-sides'

/** A difference the update lists but does not apply: the project keeps `before`, the template says `after`. */
export type KeptAttributeChange = AttributeChange & {
	reason: KeptAttributeReason
	/** A not-permitted edit or a conflict waiting for `takeOver` or `keep`. */
	undecided?: true
}

/** A text the update lists but does not write: the project keeps `before`, the template says `after`. */
export type KeptTextChange = TextChange & { reason: KeptAttributeReason; undecided?: true }

/**
 * Why a change cannot be written as it is suggested, so that its group waits for an explicit decision:
 * - `value-outside-enumeration`: the project's value, which it may set, is not among the values the template's type
 *   now allows; accepted, the template's value is written, skipped, the project's stays;
 * - `names-deleted-data`: a reference (`FCDA`, `ExtRef`) names data the update deletes (a logical node, a device or a
 *   control block it removes, a data object or attribute a logical node's new type lacks); accepted, the entry is
 *   removed or the input's source cleared; skipped, it stays and the group deleting the data cannot be accepted;
 * - `unbinds-another-ied`: the removal, in the specification of an IED an update updates, deletes an LNode the project
 *   bound to another IED; accepted, it goes with that binding (nothing in the other IED changes), skipped, it stays;
 * - `changes-another-ied`: accepting the group, in an IED update, changes another IED (`report.otherIedImpacts` lists
 *   what); accepted, it is written with that change, skipped, the other IED stays as it is. The subscription
 *   bookkeeping the commit then does (a registration on a control block, a supervision value) is listed in
 *   `report.implementationConflicts.lost`, never decided;
 * - `name-taken`: a first placement of an IED with `collisions: 'refuse'` whose name another IED of the project holds;
 *   accepted with a free name (`values.name`), placed under it; skipped, nothing is placed (`needsName` proposes one);
 * - `name-template`: a first placement of an IED with `collisions: 'refuse'` named `TEMPLATE`, the name of an IED type
 *   not bound to a place in the project: decided as `name-taken` (`needsName` proposes a numbered name);
 * - `removed-but-changed`: an IED update given the version of its file the IED was placed from: the newer version drops an
 *   element the project changed inside; accepted, it is removed (the newer version's), skipped, it stays (the project's);
 * - `deleted-but-changed`: the same update: the project deleted an element the newer version changed; accepted, it is
 *   added as the newer version has it, skipped, it stays deleted;
 * - `not-permitted`: an IED update given its base, `notPermitted: 'decide'`: the project deleted a part only the device's
 *   tool may delete; accepted, it is added as the device file has it, skipped, it stays deleted;
 * - `no-default`: the report's decision policy (`every-change`) leaves no change a default: accepted, it is written,
 *   skipped, it is not.
 */
export type DecisionRequiredReason =
	| 'value-outside-enumeration'
	| 'names-deleted-data'
	| 'unbinds-another-ied'
	| 'changes-another-ied'
	| 'name-taken'
	| 'name-template'
	| 'removed-but-changed'
	| 'deleted-but-changed'
	| 'not-permitted'
	| 'no-default'

/**
 * One element's attributes compared: the changes an accepted update writes, its type references naming a type of other
 * content, and those it keeps.
 */
export type AttributeComparison = {
	changes: AttributeChange[]
	typeChanges: AttributeChange[]
	kept: KeptAttributeChange[]
	/** A setting the device lets the system tool configure was taken over: the newer version's is listed and written. */
	takenOver?: true
	/** A fork: the references the newer revision points at a uuid the fork does not hold. */
	unresolvedRetargets?: RetargetUnresolved[]
}

/** A reference's uuid attribute the newer revision of a fork points at a uuid the fork does not hold, and that uuid. */
export type RetargetUnresolved = {
	attribute: string
	uuid: string
}

export type DiffNode = {
	change: DiffChange
	tagName: string
	/** An `added` node the project deleted, a part only the device's tool may delete: the update puts it back. */
	notPermitted?: true
	/** Source (template) element — present for `added` / `modified` / `unchanged`. */
	sourceRef?: AnyRefOrRecord
	/** Instance element — present for `removed` / `modified` / `unchanged`. */
	instanceRef?: AnyRefOrRecord
	/** A `moved` node's instance parent before the move: where the instance element is now. */
	movedFrom?: AnyRefOrRecord
	/**
	 * A `moved` node's parent after the move: the instance element its source parent pairs with, or that source parent
	 * itself when it is `added` (resolved through its clone when the update is applied).
	 */
	movedTo?: AnyRefOrRecord
	/**
	 * The element this node became in the APPLIED document, filled by `apply` on the report it
	 * returns (undefined on a pure `report`). Completes the source/instance/applied triple: a
	 * matched/modified node resolves to its `instanceRef` element, an `added` node (and added
	 * companions) to its freshly-cloned element, a `removed` node to nothing. Lets a consumer relate
	 * the report to the apply result by reading the node — no structural re-correlation.
	 */
	appliedRef?: AnyRefOrRecord
	/**
	 * Attribute deltas — present for `modified`, and on an `added` node of a copy: a value renewed against the source's
	 * (an identifier made fresh).
	 */
	attributeChanges?: AttributeChange[]
	/**
	 * An element the system tool made (no lineage) that gives way to the source element of its key, in an update started
	 * from the IED the consumer names: renumbered (`attributeChanges` names the field, its old and new value), listed in
	 * the group of the source element it gives way to (this ref), written when that group is.
	 */
	givesWayTo?: AnyRefOrRecord
	/**
	 * The type references of the element (an `LNode`'s `lnType`) whose type the template gives other content than the
	 * project's — `before` the id the instance names, `after` the id the template names (in its own document: the two
	 * may be equal) — present for `modified`. Accepted, the update brings the template's type into the project through
	 * its closure (an equal type the project holds reused, a free id kept, a taken one forked) and points the element at
	 * it; the type it leaves goes when nothing else names it. An equal type under another id is no change.
	 */
	typeChanges?: AttributeChange[]
	/**
	 * The text the template gives an element holding text only (a vendor `Private`, a `BayType`), when it differs from
	 * the instance's — present for `modified`: written as an attribute change is, kept when declined.
	 */
	textChange?: TextChange
	/**
	 * Present on a `modified` SCL `Private` holding XML of another namespace (a vendor's) whose content differs from the
	 * template's: the content is compared as a whole, and accepted, replaced as one change. The `Private`'s elements are
	 * not listed one by one.
	 */
	contentReplaced?: true
	/**
	 * The template's changes the update does not apply, with why — present on a matched node (`modified` or
	 * `unchanged`) that has any. They neither make the node `modified` nor open a decision: there is nothing to accept.
	 */
	keptAttributeChanges?: KeptAttributeChange[]
	/** The text the template gives that the update does not write, with why: see `KeptTextChange`. */
	keptTextChange?: KeptTextChange
	/**
	 * Present on a change the consumer took over (`Resolution.takeOver`): the project kept it otherwise
	 * (`keptTextChange`), it is now listed and written as any change.
	 */
	takenOver?: true
	/** Present on a change that cannot be written as suggested: its group waits for a decision, see `DecisionGroup`. */
	requiresDecision?: DecisionRequiredReason
	/**
	 * Present on a removal the device states (an entry of a data set it fixes, or past the most it may hold): written
	 * whatever the decisions, so its group is not the consumer's to skip (`DecisionGroup.forced`).
	 */
	forced?: true
	/**
	 * Present on a `modified` address value of a connection the project holds (a `P` of its `Address`, or of a `GSE`'s
	 * or an `SMV`'s): the value is the system tool's, so its group is suggested `skip`; accepted, the newer version's text
	 * is written.
	 */
	projectValue?: true
	/**
	 * Present on an `added` node that collides with an element the instance holds where it lands, on a key none of
	 * whose fields can be changed (an `LNode` sharing class, instance, prefix, device and IED with one the project
	 * added): its group cannot be accepted unless an accepted group removes `collidesWith` — `apply` refuses it with
	 * `IDENTITY_COLLISION` before anything is written.
	 */
	identityCollision?: IdentityCollision
	/**
	 * Present on a reference paired with the template's by the names of what both name, their uuids disagreeing: the
	 * placeholder lineage of the project's target that let it (`Resolution.referencesByName: 'placeholders'`). Listed
	 * in `DiffReport.warnings`.
	 */
	pairedByName?: string
	/**
	 * Present on a node paired with the template's among instance siblings that are the very same thing: references
	 * naming the same target and data, or elements of the same key. Such twins are paired in order. Listed in
	 * `DiffReport.warnings`.
	 */
	pairedAmongTwins?: true
	/**
	 * Present on an IED element paired with the template's by its key (the key, as `name=value` parts; `only <tag>` for a
	 * tag without key the schema holds once, an `LN0`, paired with the one instance element of its tag left free) where
	 * its lineage
	 * names nothing the template holds — an IED file imported again, whose uuid-less elements got other uuids. Listed in
	 * `DiffReport.warnings`.
	 */
	pairedByKey?: string
	/**
	 * A fork only: the references of the element the newer revision points at an element the fork does not hold (its
	 * uuid attribute, and the uuid named there): each keeps what it names. Listed in `DiffReport.warnings`
	 * (`reference-retarget-unresolved`).
	 */
	retargetUnresolved?: RetargetUnresolved[]
	/**
	 * Present on a matched data set whose entries the template lists in another order than the update would leave them
	 * (the order is the order the data is sent in): `apply` writes the template's order, the project's own entries
	 * after the entry each followed. Makes the node `modified`.
	 */
	orderChange?: OrderChange
	/**
	 * Present on a data set entry the project holds that the newer version drops, and says why: `data-set-modifiable`
	 * (a `target-only` entry, the device lets the system tool modify the data set: kept unless its removal is accepted),
	 * `data-set-fixed` (a `removed` entry, the device fixes the data set: the newer version's entries are the data set),
	 * `data-set-over-max` (a `removed` entry: keeping the project's entries would pass `maxAttributes`), `supervision` (a
	 * `target-only` LGOS or LSVS the file dropped, kept given `Resolution.supervision: 'keep-project'`, or the last one
	 * of a category whose `SupSubscription` maximum is above 0), `supervision-not-admitted` and `supervision-over-max` (a
	 * `removed` LGOS or LSVS the project made, that the device's `SupSubscription` does not admit, or that would pass its
	 * maximum: removed whatever the decisions, see `DecisionGroup.forced`).
	 */
	reason?: ElementReason
	/**
	 * Present on the IED an update changes when the device's `SupSubscription` has something to tell of a category of
	 * supervision logical nodes (`LGOS`, `LSVS`): the written ones pass the maximum, or the file drops the last one and one
	 * is kept. Listed in `DiffReport.warnings`.
	 */
	supervisionFindings?: SupervisionFinding[]
	/**
	 * Present on a matched data set whose entries the update changes (one added, removed or put in another order): the
	 * configuration revision each control block naming it takes, one above its own (the project's own blocks included) —
	 * except a block the template no longer holds (anywhere in the IED); one the template raises above it itself is
	 * listed for when its own change is skipped (`onlyIfBlockSkipped`).
	 * Written by `apply` with the changes of the entries; lists, opens no decision of its own.
	 */
	confRevBumps?: ConfRevBump[]
	/** Present when a control block naming the data set cannot be raised (see `ConfRevNotRaised`): the report warns. */
	confRevNotRaised?: ConfRevNotRaised[]
	/** Present on the `Val` of a name plate revision the update does not raise (see `RevisionNotRaised`): the report warns. */
	revisionNotRaised?: RevisionNotRaised
	children: DiffNode[]
	/** Present on a changed node of an IED update report: who owns the change, see `ChangeOwnership`. */
	ownership?: ChangeOwnership
}

/** Why a data set entry, or a supervision logical node, the newer version drops or the device's limits refuse is kept or removed: see `DiffNode.reason`. */
export type ElementReason =
	| 'data-set-modifiable'
	| 'data-set-fixed'
	| 'data-set-over-max'
	| 'supervision'
	| SupervisionRefusal

/** The order the template gives the entries of a data set: see `DiffNode.orderChange`. */
export type OrderChange = { tagName: 'FCDA' }

/** One control block's `confRev` raised because the data set it names changed. */
export type ConfRevBump = {
	controlBlock: AnyRefOrRecord
	before: string
	after: string
	/**
	 * Present when the template raises the block's revision itself (its own change, listed on its node): this raise is
	 * written only when that change is skipped, the template's value otherwise.
	 */
	onlyIfBlockSkipped?: true
}

/** A control block whose `confRev` a data set change cannot raise: no unsigned 32-bit number, or at its limit. */
export type ConfRevNotRaised = {
	controlBlock: AnyRefOrRecord
	value: string
	refusal: RevisionRefusal
}

/** A name plate revision (`paramRev`, `valRev`) a change of parameters cannot raise: no `INT32`, or one the step takes past it. */
export type RevisionNotRaised = {
	revision: string
	value: string
	refusal: RevisionRefusal
}

/** An element's text, as the instance holds it (`before`) and as the template gives it (`after`). */
export type TextChange = {
	before: string
	after: string
	/** The version of the device file the IED was placed from held this text (see `AttributeChange.base`). */
	base?: string
	/** The change undoes the project's edit of a part only the device's tool may change. */
	notPermitted?: true
}

export type DiffSummary = {
	added: number
	removed: number
	modified: number
	/** The elements the source puts under another parent, each one change (`moved`). */
	moved: number
	/**
	 * The template's changes the update lists but does not apply (`keptAttributeChanges` across the tree). They open
	 * no decision, but for the `undecided` ones (a not-permitted edit waiting for `takeOver` or `keep`): an instance can
	 * be `upToDate` and still carry some.
	 */
	kept: number
	/** Of the kept changes, the not-permitted edits waiting for `takeOver` or `keep` (`notPermitted: 'decide'`). */
	undecided?: number
}

/**
 * The engine's per-instance diff primitive: one instance's change `root` tree, its
 * decision `groups`, and its `summary`. The report builders enrich this into a
 * {@link ReportInstance} (title / linkage) and aggregate several into a
 * {@link DiffReport}. Internal to the report pipeline — consumers see `DiffReport`.
 */
export type InstanceDiff = {
	root: DiffNode
	groups: DecisionGroup[]
	summary: DiffSummary
	/** Where the shared source elements this instance refers to land in the project. */
	mappings?: ReportMapping[]
	/**
	 * Its references naming what the placement does not place (a connectivity node no file of the template holds, an
	 * element left out), with those of the shared elements it refers to: neither listed nor written, told of.
	 */
	referencesNotPlaced?: ReferenceOutsideScope[]
	/** In an IED walk, what the key pass paired (`pairByKeyOnLineageMiss`): absent for a first placement. */
	keyPairings?: KeyPairings
}

/**
 * A decision unit for the full track. The user decides
 * on a GROUP, never on an individual element.
 *
 * - `primary` is the recognizable change ("add Function X").
 * - `companions` are its dependent changes that TRAVEL with it (structural
 *   content now; reference-linked satellites / type-closure / provenance are a
 *   follow-up). They are display-only — never independently toggled.
 * - `dependsOn` are group ids this group requires (skip a parent → its
 *   dependents are disabled). Empty in the first slice.
 */
export type DecisionGroup = {
	/** Stable key of the primary; also the key in the `decisions` map. */
	id: string
	change: Exclude<DiffChange, 'unchanged'>
	/** Coarse label (`"<change> <tag>"`); the UI enriches it via `info.of(primary.sourceRef ?? instanceRef)`. */
	title: string
	primary: DiffNode
	companions: DiffNode[]
	dependsOn: string[]
	suggestedAction: 'accept' | 'skip'
	/**
	 * Present when the group cannot take its suggested action: `apply` refuses decisions that do not name it, with
	 * `DECISION_REQUIRED`. Why, from its primary: see `DecisionRequiredReason`.
	 */
	requiresDecision?: DecisionRequiredReason
	/** The group's primary is a forced removal: the apply writes it whatever the decisions, a skip is ignored. */
	forced?: true
	/**
	 * A first placement of an IED asking for a name (`requiresDecision: 'name-taken'` or `'name-template'`): the name it
	 * cannot keep (`taken`: one the project holds, or `TEMPLATE`) and the one numbering would write (`proposal`), so every
	 * consumer offers the same proposal.
	 */
	needsName?: { taken: string; proposal: string }
	/**
	 * A change of an address value of a `GSE` or an `SMV` the project holds: each IED subscribing the control block it
	 * addresses, with its inputs naming that block and the block's registrations of it. Information only, in the
	 * document's order of the IEDs.
	 */
	subscribedBy?: ControlBlockSubscriber[]
	/**
	 * The primary element's user-editable attributes with their edit mode
	 * (schema-derived via the attribute classifier), tagged at report time so the UI
	 * renders inputs directly from the report without re-deriving. Omitted until the
	 * report surface tags it.
	 */
	editableAttributes?: EditableAttribute[]
	/**
	 * What accepting the group makes the delete hooks do outside what it removes: each reference elsewhere in the
	 * project naming an element the group removes, `deleted`, or `cleared` when it keeps its content (a signal input,
	 * a data setting: its uuid, path and companion attributes go). Read only: nothing to decide, the apply writes it
	 * with the removal. Absent when nothing outside is touched, or the group removes nothing.
	 */
	sideEffects?: RemovalSideEffect[]
	/**
	 * A copy: the group placing a root (the Function copied; the Application and each Function it composes) whose key a
	 * sibling where it lands holds already, with the values the engine numbers instead — those the apply writes unless
	 * the review types others.
	 */
	keyTaken?: KeyTaken
	/**
	 * `'references'`: the group keeps the references a copy carries out of what it copies, of one family (`references`):
	 * skipped, each is dropped as its `effect` says (a `deleted` holder is not written, a `cleared` one is written without
	 * its source); kept, each is written as the source holds it.
	 */
	kind?: 'references'
	/** The references a `kind: 'references'` group decides: each holder, what it names, and what a skip does to it. */
	references?: OutsideReference[]
	/** Present on a group of an IED update report: the owners and flags of its nodes together, see `ChangeOwnership`. */
	ownership?: ChangeOwnership
}

/** A reference a copy carries out of what it copies: kept, or — skipped — its link cleared or its holder not written. */
export type OutsideReference = {
	holder: ReportedElement
	target: ReportedElement
	effect: 'cleared' | 'deleted'
	/**
	 * An IED copy kept: the registration the copy takes on the control block the holder subscribes to, written on the
	 * publisher with the copy: `iedname` (an `IEDName`), `client` (a `ClientLN` per logical node), `full` (the block's
	 * clients are at their maximum) `fixed` (the publisher's engineering right is fixed) or `unsettled` (the copy's access point on the publisher's subnetwork cannot be settled): none of these is written.
	 */
	registration?: {
		controlBlock: ReportedElement
		kind: 'iedname' | 'client' | 'full' | 'fixed' | 'unsettled'
	}
}

/**
 * What accepting a group of an IED update would change in another IED, listed before the decision with the group bringing
 * it (`groupId`, waiting for a decision: `changes-another-ied`, or `names-deleted-data` for a reference to deleted data):
 * an input of `ied` `deleted` (holding no internal address) or `cleared` with what the update removes (its source, its
 * internal address kept), an input subscribed to data no entry of a control block of the updated IED sends any more
 * `cleared` of that control block (cleared once every group listing it is accepted), or a reference `renamed` with an element of the updated IED it names.
 */
export type OtherIedImpact = {
	/** The name of the IED changed. */
	ied: string
	/** The IED changed, when the project holds one of that name: absent when an element names an IED the project does not hold. */
	iedRef?: Scl.Ref<'IED'>
	element: { tagName: string; id: string }
	effect: 'deleted' | 'cleared' | 'renamed'
	groupId: string
	/**
	 * Present when the element sits in an IED with the `fix` engineering right, or received with the `dataflow` right
	 * where its write is none of the project's dataflow actions: never written, it is left as it is whatever the
	 * decision, and makes no group wait for one.
	 */
	kept?: GuardedIedReason
}

/**
 * A reference outside what a group removes that the removal deletes or clears: see `DecisionGroup.sideEffects`. With
 * `kept`, it sits in an IED with the `fix` engineering right (or received with `dataflow`, the write none of the
 * project's dataflow actions) and the removal leaves it as it is.
 */
export type RemovalSideEffect = {
	element: { tagName: string; id: string }
	/**
	 * `conf-rev-not-raised`: a control block that sends a data set the removal deletes keeps a `confRev` that cannot be
	 * raised (no unsigned 32-bit number, or 10000 past its limit): the commit leaves it as it is. Listed beside its `cleared`.
	 */
	effect: 'deleted' | 'cleared' | 'conf-rev-not-raised'
	kept?: GuardedIedReason
}

/**
 * One instance in a report: a linked template instance (`Application`/`Function`) with
 * its diff tree, its decision groups, and its linkage/up-to-date status. The report is a
 * list of these — a changed instance and an up-to-date instance render through the same
 * shape (the up-to-date one simply has no `groups`).
 */
/** How an IED update found the IED of the project it updates: see `ReportInstance.correlation`. */
export type InstanceCorrelation = 'lineage' | 'started-from' | 'name'

/**
 * What an IED update compared the project's IED with, given a base (`baseQuery`): `compared`, the base is the version
 * of the device file the IED last records (`recorded`), three-way; `set-aside`, the IED records no device file of the
 * update's type, so nothing proves the base and the update ran without it.
 */
export type TemplateBaseComparison =
	| { status: 'compared'; base: SclFileReferenceValues; recorded: SclFileReferenceValues }
	| { status: 'set-aside'; reason: TemplateBaseSetAsideReason; base: SclFileReferenceValues }

/** Why a base given to an IED update was not used. */
export type TemplateBaseSetAsideReason = 'no-device-file-reference'

export type ReportInstance = {
	/** The instance root record (`Application`/`Function`). Omitted for a first-time instantiate. */
	rootRef?: AnyRefOrRecord
	/**
	 * A first placement made several times (a primary the template gained, placed for each instance of
	 * the template): the project element this one is made for — the level it lands under (a primary of
	 * a substation template), or the instance of the application it is placed for (a function the
	 * application gained). Its groups are scoped to it, so each is decided on its own. Absent when the
	 * placement is made once. On a primary the update moves to another level: the instance of the unit
	 * it moves in.
	 */
	placedFor?: AnyRefOrRecord
	/** Human-readable title of the instance root (`info.of`). */
	title: string
	/** Recognised as an instantiation of the loaded template (provenance or `templateUuid` lineage). */
	linked: boolean
	/**
	 * How an IED update found the IED of the project it updates: `lineage`, the IED carries the source IED's uuid as its
	 * lineage; `started-from`, no lineage names it (a device file without uuids, imported anew) and the update starts from
	 * the IED the consumer names, its elements paired by their keys; `name`, an IID whose IED carries another uuid than
	 * the IED the consumer names, of its name and device: read as `started-from` (the root held, the elements paired by
	 * their keys), the project's uuids kept. Absent for any other instance.
	 */
	correlation?: InstanceCorrelation
	/** An IED update given a base: see {@link TemplateBaseComparison}. Absent without a base, and on any other instance. */
	templateBase?: TemplateBaseComparison
	/**
	 * Nothing to apply for this instance (`groups.length === 0`). It may still carry changes the update keeps
	 * (`keptAttributeChanges` in its `tree`, counted in the report's `summary.kept`).
	 */
	upToDate: boolean
	/** The full diff tree for this instance (unchanged context included). */
	tree: DiffNode
	/** The change tree folded into accept/skip units for this instance. */
	groups: DecisionGroup[]
	/** Where the shared source elements this instance refers to land in the project. */
	mappings: ReportMapping[]
	/**
	 * The template's functional variants the instance did not select (an application instance holding one variant of
	 * a set the template holds several of), as the template holds them. Neither they nor what they bring are added or
	 * listed as changes; there is nothing to decide. Absent when the instance selected nothing.
	 */
	variantsNotSelected?: AnyRefOrRecord[]
	/**
	 * On a first placement of an application, what its roles refer to that is not placed (a variable applying to nothing
	 * the placement places or lands on; a variable or a behaviour description inside a function the application stands
	 * on that holds no copy of it): neither it nor the reference to it is written. Absent when there is none.
	 */
	satellitesNotPlaced?: AnyRefOrRecord[]
	/**
	 * The references of what it places naming what the placement does not place (a terminal on a node of a bay the
	 * template does not hold, a reference by uuid to an element left out): not written, they would name nothing in the
	 * project. Absent when there is none.
	 */
	referencesNotPlaced?: ReferenceOutsideScope[]
	/**
	 * On a first placement of an IED a substation template carries, the inputs of the IED from an IED the placement does
	 * not carry whose names name an element of the project: each with the elements it may be bound to. Offered, never bound:
	 * the consumer chooses (`Resolution.inputProposals`). An input naming nothing in the project is not listed; absent
	 * when there is none.
	 */
	inputProposals?: InputProposal[]
}

/**
 * An input of a carried IED (`input`, the template's `ExtRef`) naming an IED the placement does not carry, and the
 * elements of the project its names name (`candidates`), in the order its pairs are read: undecided.
 */
export type InputProposal = {
	input: AnyRefOrRecord
	candidates: AnyRefOrRecord[]
}

/** An element a report names: its tag and record id. */
export type ReportedElement = { tagName: string; id?: string }

/** An IED subscribing a control block: its inputs naming the block, and the block's registrations of it. */
export type ControlBlockSubscriber = {
	ied: ReportedElement
	inputs: ReportedElement[]
	registrations: ReportedElement[]
}

/**
 * The target a report was made for, as `query.lifecycle.report` reads it: the documents (their record ids), the
 * layer, the template element, where it lands, the operation (the one asked for; when none is, `instantiate` for an
 * ICD's IED with no `targetInstance`, `template` otherwise), the instance asked for, if any, and
 * for an IED the type of file the source is, read from its extension.
 */
export type ReportTarget = {
	document: string
	source: string
	/** The document id of the base the report compared with (`baseQuery`), any verb taking one: `apply` refuses another. */
	base?: string
	verb: LifecycleVerb
	ref: ReportedElement
	anchor: ReportedElement
	/**
	 * The operation the report ran: the one asked, else the default (an ICD's IED: `instantiate` with no
	 * `targetInstance`, `template` with one; any other target `template`). `apply` runs the same.
	 */
	scenario: LifecycleScenario
	targetInstance?: ReportedElement
	/** The type of file the source is (`.isd`, `.icd`, `.iid`, or `.scd`, `.xml` and none for an SCD): an IED's report only. */
	fileType?: SclFileType
	/** What a first placement does with a taken name, asked or the scenario's default: an IED's report only. */
	collisions?: IedCollisions
	/**
	 * An IED placed with no scenario asked, as a new IED (an ICD's, no `targetInstance`): the record ids of the IEDs the
	 * project held placed from the source when the report was made. `apply` refuses the report once the project holds
	 * another (`REPORT_STALE`).
	 */
	placedFrom?: string[]
	/** Where the placed IED's connections land, as asked (an IED's report only), sorted by source connection. */
	connectionLandings?: ReportedLanding[]
	/** The source connections of the IED not placed, as asked (an IED's report only), sorted. */
	leftOut?: string[]
}

/** A connection landing as a report records it: the source connection, and the subnetwork it lands on or is named. */
export type ReportedLanding =
	| { id: string; existing: ReportedElement }
	| { id: string; create: string }

/** What a report applied to another target differs on first: `report` when it carries no target. */
export type ReportTargetField = keyof ReportTarget | 'report'

export type DiffReport = {
	/**
	 * The target the report was made for, written by `query.lifecycle.report`. `tx.lifecycle.apply` refuses a report
	 * applied to another target, or carrying none (`REPORT_TARGET_MISMATCH`). The per-layer reports the surface is
	 * built from carry none.
	 */
	target?: ReportTarget
	/**
	 * How the report's changes are decided (see {@link DecisionPolicy}), written by `query.lifecycle.report`: `apply`
	 * refuses the decisions it does not take. The per-layer reports the surface is built from carry none.
	 */
	decisionPolicy?: DecisionPolicy
	/** One entry per reported instance (`Application`/`Function`). */
	instances: ReportInstance[]
	/**
	 * `false` = fast track (apply headless): a first-time instantiate or nothing changed
	 * anywhere. `true` = full track: some instance has changes to resolve.
	 */
	needsDecisions: boolean
	summary: DiffSummary
	/** Where each shared source element lands in the project — one entry per source element. */
	mappings: ReportMapping[]
	/**
	 * The instances of the template already in the project that the report covers: what an update
	 * reaches (an application, a function, a placed unit), not the functions an application composes.
	 * None on a first placement.
	 */
	templateInstances: AnyRefOrRecord[]
	/**
	 * Set when the consumer started from a level ABOVE the one the template was made for: its content
	 * cannot stay there and lands below, on the levels its placement mappings say.
	 */
	offLevel?: OffLevel
	/**
	 * A fork's report: whether it was given the previous revision of the file (`given`) — an element the project
	 * holds that the newer revision lacks is then removed when the previous revision held it — or not (`absent`):
	 * every such element is listed as the project's own and kept by default, since nothing tells one the newer
	 * revision dropped from one the project added. Absent from the report of another scenario.
	 */
	revisionBase?: 'given' | 'absent'
	/**
	 * The units of an SSD template the report acts on, when the element named comes with the units linked to it by a
	 * reference (a terminal of one on a connectivity node of the other): they are placed and updated together, unless the update starts below their level (then only what the start holds is
	 * updated, and the report warns, see `template-part-not-updated`).
	 */
	scopeUnits?: ReportedElement[]
	/** What the report did that the consumer should know of: see {@link ReportWarning}. Absent when nothing. */
	warnings?: ReportWarning[]
	/**
	 * An IED update only: what accepting would change in other IEDs, each with the group bringing it (see
	 * {@link OtherIedImpact}), for a consumer to show before the decision. Absent when none. The subscription
	 * bookkeeping the commit does once an input loses its subscription (registrations, supervision values) is not
	 * listed here: `implementationConflicts.lost` lists it, never decided.
	 */
	otherIedImpacts?: OtherIedImpact[]
	/**
	 * An IED update only: the LNodes whose implementation the update leaves short of their specification (the binding
	 * kept), and the system engineering it loses (dropped bound inputs, subscriptions of other IEDs that end, entries and
	 * supervisions it removes, with the bookkeeping the commit then does), each with the groups bringing it (see
	 * {@link ImplementationConflicts}). Information: no group waits for it. Absent when both lists are empty.
	 */
	implementationConflicts?: ImplementationConflicts
	/**
	 * A copy (`scenario: 'copy'`): the copied LNodes released from the IED that does not travel with it, each with what
	 * the apply writes on its copy. Absent for another scenario.
	 */
	unbinds?: CopyUnbind[]
	/**
	 * A copy: every refusal the commit of the copy would raise (an incoherent uuid reference it creates), listed before
	 * it is written, naming the source element; empty when none. The commit refuses with the first. Absent for another
	 * scenario.
	 */
	refusals?: CommitRefusal[]
}

/**
 * `reference-paired-by-name`: a reference of the project (`reference`) paired with the template's (`source`) by the
 * names of what both name, their uuids disagreeing: the project's target carries the placeholder `lineage`, which the
 * consumer lets pair by name (`Resolution.referencesByName: 'placeholders'`).
 */
export type ReportWarning =
	| {
			/**
			 * A template update started below the level its unit sits on (a template of several units, linked or not): only what the start holds
			 * is compared; the level above (`instance`, the project's) and what it holds outside the start are neither
			 * compared nor changed. `template` is the template's level.
			 */
			code: 'template-part-not-updated'
			reason: 'started-below-frame'
			template: ReportedElement
			instance: ReportedElement
	  }
	| {
			/**
			 * A connection landed on a subnetwork the project holds whose `type` is not the source subnetwork's: it is written
			 * there as asked. `connection` is the source `ConnectedAP`, `subNetwork` the project's.
			 */
			code: 'connection-landing-type-differs'
			connection: ReportedElement
			subNetwork: ReportedElement
			sourceType?: string
			landingType?: string
	  }
	| {
			/**
			 * The newer version of an IED's file puts a connection the project holds (`connection`, on `subNetwork`) on
			 * another subnetwork, named `sourceSubNetwork` there (`source` is its connection): the project's subnetwork stays,
			 * and nothing the newer version gives in that connection is listed nor written.
			 */
			code: 'connection-subnetwork-kept'
			connection: ReportedElement
			subNetwork: ReportedElement
			source: ReportedElement
			sourceSubNetwork: string
	  }
	| {
			/**
			 * A landing or a left-out named a connection of an access point the IED already connects: the connection stays
			 * where it is, and what the new version adds in it lands in it. `connection` is the project's `ConnectedAP`,
			 * `source` the source's.
			 */
			code: 'connection-landing-ignored'
			connection: ReportedElement
			source: ReportedElement
			option: 'landing' | 'left-out'
			reason: 'already-connected'
	  }
	| {
			/**
			 * A copy read from another document: a reference it carries out of what it copies naming nothing in the
			 * document, dropped in its family's shape with no choice — an input or an output kept with its link removed and
			 * its expected data filled (`cleared`), a terminal or a function reference not written (`deleted`).
			 */
			code: 'copy-reference-dropped'
			holder: ReportedElement
			family: ProcessReferenceFamily
			effect: 'cleared' | 'deleted'
	  }
	| {
			code: 'reference-paired-by-name'
			reference: AnyRefOrRecord
			source?: AnyRefOrRecord
			lineage: string
	  }
	| {
			/**
			 * A reference paired with the template's among instance references naming the very same thing: such twins
			 * are paired in order, which is right whichever pairs with which, but the file holds the same entry twice.
			 */
			code: 'identical-references-paired-in-order'
			/** The instance's reference. */
			reference: AnyRefOrRecord
			/** The template's reference it paired with. */
			source?: AnyRefOrRecord
	  }
	| {
			/**
			 * An element that is no reference, paired with the template's among instance elements of the very same key
			 * (the same label twice): such twins are paired in order.
			 */
			code: 'identical-elements-paired-in-order'
			/** The instance's element. */
			reference: AnyRefOrRecord
			/** The template's element it paired with. */
			source?: AnyRefOrRecord
	  }
	| {
			/**
			 * The supervision logical nodes (`LGOS` or `LSVS`) the update writes pass the maximum the device's
			 * `SupSubscription` gives their category (`maxGo`, `maxSv`): the project's own ones past it are removed, the
			 * file's own ones are written all the same. Told once per category.
			 */
			code: 'supervision-over-max'
			instance: AnyRefOrRecord
			lnClass: 'LGOS' | 'LSVS'
			maximum: number
			/** How many the update writes. */
			written: number
	  }
	| {
			/**
			 * The file drops the last supervision logical node of a category whose `SupSubscription` maximum is above 0, which
			 * must keep one in its data model: the project's `logicalNode` stays.
			 */
			code: 'supervision-last-removed'
			instance: AnyRefOrRecord
			lnClass: 'LGOS' | 'LSVS'
			logicalNode: AnyRefOrRecord
	  }
	| {
			/**
			 * A data set whose entries of the project's the update removes because the device fixes its structure
			 * (`data-set-fixed`), or because keeping them would pass the most entries it may hold (`data-set-over-max`).
			 * Told once per data set, on top of each entry listed removed.
			 */
			code: 'data-set-entries-removed'
			dataSet: AnyRefOrRecord
			reason: 'data-set-fixed' | 'data-set-over-max'
	  }
	| {
			/**
			 * A control block naming a data set the update changes whose configuration revision is not raised: its value is
			 * no unsigned 32-bit number (`invalid`), or at its limit (`overflow`). Set it by hand.
			 */
			code: 'conf-rev-not-raised'
			/** The project's control block. */
			reference: AnyRefOrRecord
			value: string
			refusal: RevisionRefusal
	  }
	| {
			/**
			 * A name plate revision (`paramRev` or `valRev`) of a logical node the update does not raise because the result
			 * would pass `INT32` (`overflow`) or the value is no `INT32` (`invalid`): the project's value stays. Set it by hand.
			 */
			code: 'revision-not-raised'
			/** The `Val` of the project's name plate revision. */
			reference: AnyRefOrRecord
			attribute: string
			/** The value the raise starts from: the greater of the project's and the file's. */
			value: string
			refusal: RevisionRefusal
	  }
	| {
			/**
			 * An IED element paired with the template's by its key: its lineage names nothing the template holds (an IED
			 * file imported again, its uuid-less elements given other uuids). `apply` writes the template element's uuid as
			 * its lineage (a fork keeps its own).
			 */
			code: 'element-paired-by-key'
			/** The instance's element. */
			reference: AnyRefOrRecord
			/** The template's element it paired with. */
			source?: AnyRefOrRecord
			/** The key it paired on: `DiffNode.pairedByKey`. */
			key: string
	  }
	| {
			/**
			 * An IED update started from the IED the consumer names (`ReportInstance.correlation: 'started-from'`, or
			 * `'name'` for an IID of another uuid): its elements paired with the source's by their keys, told once instead
			 * of one `element-paired-by-key` each.
			 */
			code: 'keys-paired'
			/** How many elements of the IED paired by key. */
			count: number
			/** The instance's elements paired among siblings of one key, in order: check each pairs as meant. */
			twins: AnyRefOrRecord[]
	  }
	| {
			/**
			 * An IED update started from the IED the consumer names (`ReportInstance.correlation: 'started-from'`), whose
			 * file's IED names another manufacturer or product type than that IED: nothing proves the file a version of its
			 * device. Each differing field gives the IED's value (`before`) and the file's (`after`). Never for
			 * `correlation: 'name'`: an IID is found by name only when its device is the IED's.
			 */
			code: 'device-identity-differs'
			/** The IED of the project the update starts from. */
			instance: AnyRefOrRecord
			manufacturer?: DeviceIdentityChange
			type?: DeviceIdentityChange
	  }
	| {
			/**
			 * A fork on an open ICD of a file whose edition gives no file identity of its own (before 2007 C 5: its Header uuid
			 * is minted on import): the other file is taken for a version of the ICD because its IED is of the same
			 * manufacturer and type, which several ICD files of one device type share. The consumer checks it is the right
			 * file. The values are the device's, each when given.
			 */
			code: 'version-not-proven'
			/** The open ICD's IED. */
			instance: AnyRefOrRecord
			manufacturer?: string
			type?: string
	  }
	| {
			/**
			 * A reference of what the placement places naming what it does not place (a terminal on a node no file of the
			 * template holds; a reference by uuid, of the frame, a role, a category, a variable or a behaviour description, to
			 * an element the placement leaves out): the reference element is not written. `attribute` is the attribute naming
			 * it (its path, else its uuid), `path` the path it was written with, when one.
			 */
			code: 'reference-not-placed'
			/** The template's reference element. */
			reference: AnyRefOrRecord
			attribute: string
			path?: string
	  }
	| {
			/**
			 * What an application's role refers to that is not placed: a variable applying to nothing the placement places
			 * or lands on, or what a function the application stands on holds no copy of.
			 */
			code: 'satellite-not-placed'
			/** The template's variable or behaviour description: neither it nor the role's reference to it is written. */
			source: AnyRefOrRecord
	  }
	| {
			/**
			 * An IED update only: an application or function of the template's specification holding no LNode of the IED,
			 * of which the IED's level holds several instances (the template placed more than once there): which is the
			 * IED's is not told, none is updated. Update the right one with its own operation.
			 */
			code: 'specification-instance-unresolved'
			/** The template's application or function. */
			source: AnyRefOrRecord
	  }
	| {
			/**
			 * A first placement of an IED from a file that is not an ISD, or a fork on an open ICD, whose file holds a process
			 * part (a `Substation`, a `Process` or a `Line`): that part is not placed nor updated, its LNodes match nothing
			 * (`lnodes`, their number).
			 */
			code: 'process-section-not-placed'
			fileType: SclFileType
			lnodes: number
	  }
	/** A first placement of an IID's IED: a reference to another IED cut or kept, see `planPlacementReferences`. */
	| PlacementCutWarning
	/**
	 * A first placement of an IID's IED: the engineering right or owner the project takes over, see `planIedOwnership`;
	 * an update from an IID: the right or owner it names that the project keeps its own of, see `readIcdForkWarnings`.
	 */
	| IedOwnershipTaken
	/** An update from an IID naming another minimum project file than the IED's own: see `readMinRequestedScdNotMet`. */
	| MinRequestedScdNotMet
	| {
			/** An IED copy written without the address of a connection, GSE or SMV (`source`): an address is never duplicated. */
			code: 'address-not-carried'
			source: AnyRefOrRecord
	  }
	| {
			/** An IED copy keeping an input the publisher cannot register it for (`reason`): the input is dropped as the group's skip does. */
			code: 'input-not-registered'
			reason: 'full' | 'fixed' | 'access-point'
			controlBlock: AnyRefOrRecord
	  }
	| {
			/**
			 * A fork only: a reference the newer revision points at another element (its uuid attribute changed) that the
			 * open document does not hold and the update does not add: it keeps the element it names.
			 */
			code: 'reference-retarget-unresolved'
			/** The reference element. */
			reference: AnyRefOrRecord
			/** The uuid attribute the newer revision changed, and the uuid it names there. */
			attribute: string
			uuid: string
	  }
	/** An update of a substation template: an IED of an instance the template's IED has no copy of (never added again). */
	| IedNotInInstance
	/** An update of a substation template: an IED copy it leaves as it is, with what it would have changed in it. */
	| IedChangesNotApplied

/**
 * A user's choice on one decision group. Either a plain accept/skip, or an object
 * carrying edited `values` for the primary's editable attributes (applied on accept —
 * e.g. a user-chosen name that overrides the auto-resolved collision value).
 */
export type GroupDecision =
	| DecisionAction
	| { action: DecisionAction; values?: Record<string, string> }

/** What a decision does with its group. */
export type DecisionAction = (typeof DECISION_ACTIONS)[number]

/**
 * The consumer's decisions, keyed by `DecisionGroup.id`. A group absent from the
 * map takes its `suggestedAction` (accept). So an empty map = accept everything.
 */
export type DecisionMap = Map<string, GroupDecision>

/** A matched node of the diff and the instance element it compares: what a rename is numbered among. */
export type RenamedNode = { node: DiffNode; child: AnyTreeRecord }

/** An added node of the diff and the source element it adds: what is compared with the instance's children. */
export type AddedChild = { node: DiffNode; source: AnyTreeRecord }

/** A node of the diff carrying an identity collision, with it. */
export type NodeIdentityCollision = { node: DiffNode; collision: IdentityCollision }

/** The identities of a source node's own references: by the uuids they name, and by the names of their targets. */
export type SourceRefIdentities = { uuids: Set<string>; names: Set<string> }

/** Whether a leftover instance reference is another instance's link, and the placeholder that paired it by name. */
export type MultiInstanceSibling = { sibling: boolean; pairedByName?: string }

/**
 * Provenance decision for a kept-leftover reference child of a shared satellite: `'removed'` when it
 * is a GENUINE removal (its target is in the source's own scope and the source no longer references
 * it), `'keep'` otherwise (another primary's link / indeterminate). See {@link diff}.
 */
export type LeftoverRefPolicy = (instanceChild: AnyTreeRecord) => Promise<'keep' | 'removed'>

/**
 * What the diffs of one update share of their reads, the document unchanged between them (a report): the references
 * naming data an update may delete, by tag, read once whatever the number of instances.
 */
export type DiffReads = { referrersByTag: Map<string, readonly AnyRawRecord[]> }

export type RemovedDecisionOfParams = {
	removalBase: RemovalBase
	node: AnyTreeRecord
}

export type WithStaysDeletedParams = {
	notSelected: ReadonlySet<string> | undefined
	basePairing: BasePairing | undefined
	valueOwnership: ValueOwnership
}
