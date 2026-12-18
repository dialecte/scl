import { defineErrors } from '@dialecte/core'

/**
 * The errors of the SCL dialecte, beside the core catalogue. Each is thrown as a structured
 * error: `key` and `code` identify the situation, `message` is the default wording, and `meta`
 * (listed for each key) says what it is about — a consumer builds its own wording from the key
 * and that data, and falls back to `message` for a key it does not know.
 *
 * `SCL1xxx` — lifecycle: the decisions and mapping choices a consumer passes.
 * `SCL2xxx` — lifecycle: what a template or a project must hold.
 * `SCL3xxx` — dataflow: a signal linked to an element that cannot implement it.
 * `SCL4xxx` — commit checks: a transaction that would leave the store incoherent.
 */
export const SCL_ERRORS = defineErrors({
	/** A mapping choice for a source element the report does not list. `meta: { sourceId }` */
	MAPPING_CHOICE_UNKNOWN: {
		code: 'SCL1001',
		message: 'The choice concerns an element the template does not bring',
	},
	/**
	 * A mapping choice for a locked mapping: the instance already carries it, or a copy landing inside the level holding
	 * the element reuses it. `meta: { sourceId, tagName }`
	 */
	MAPPING_CHOICE_LOCKED: {
		code: 'SCL1003',
		message: 'The mapping of this element is fixed: the consumer does not choose it',
	},
	/**
	 * A mapping choice onto an element that is not a candidate.
	 * `meta: { sourceId, tagName, chosen: { tagName, id } }`
	 */
	MAPPING_CHOICE_NOT_A_CANDIDATE: {
		code: 'SCL1004',
		message: 'The element chosen is not one this element of the template can land on',
	},
	/**
	 * A write was asked while where an element of the template lands is the consumer's to choose.
	 * `meta: { sourceId, tagName, kind: 'level' | 'shared', operation? }`
	 */
	MAPPING_UNDECIDED: {
		code: 'SCL1005',
		message: 'Where an element of the template lands is not decided',
	},
	/** A group is accepted while a group it depends on is skipped. `meta: { groupId, dependencyId }` */
	DECISION_DEPENDENCY_SKIPPED: {
		code: 'SCL1006',
		message: 'A change is accepted while a change it depends on is skipped',
	},
	/**
	 * A previous revision is given to an operation that is not a fork, or a base to a template update that reads none
	 * (only an IED's does). `meta: { scenario }`
	 */
	REVISION_BASE_WITHOUT_FORK: {
		code: 'SCL1007',
		message:
			'A previous revision is given to an operation that reads none (only a fork, or an IED update from an ICD, does)',
	},
	/**
	 * The previous revision given to a fork is another file: its Header names another file than the newer
	 * revision's. `meta: { reason: 'revision', fileUuid, baseFileUuid }`. The base given to an IED template update describes another device
	 * than the newer version: `meta: { reason: 'template-base', fileUuid?, baseFileUuid?, manufacturer?, type?,
	 * baseManufacturer?, baseType? }`. The base given to an IED update is not the version of its device file the IED last
	 * records: `meta: { reason, recorded, base }` (each `{ fileType, version, revision, fileName, fileUuid }`), the reason
	 * `template-base-file` (both name a file uuid and they differ: update without the previous version),
	 * `template-base-recorded-version-missing` (the IED's reference states no version) or `template-base-version-missing`
	 * (the base's Header states none), both with `missing: ['version']`, or `template-base-version` (another file type,
	 * version or revision): check the version and update manually, or pick the file the IED names.
	 */
	REVISION_BASE_OTHER_FILE: {
		code: 'SCL1008',
		message: 'The previous revision given is another file',
	},
	/**
	 * An option takes a value the operation does not offer yet, given or by default: an extract writing a new revision
	 * of the file the element came from (`as: 'revision'`), an FSD holding a function of a line or a process at its own
	 * level (`placement: 'source-level'`, the default), a source file of an extension the operation does not read
	 * (`sourceExtension`), an IED report reconciling an IED the project already holds (`scenario`: `template` or
	 * `fork`), an IED read from an IID or an SCD or the IED of an ISD instance file (`source`: `iid`, `scd`,
	 * `isd-instance`). `meta: { option, value, reason? }` — `reason` is the word of a lifecycle refusal (a copy, an IED
	 * placement or update), the one `LifecycleRefusalReason` names.
	 */
	OPTION_NOT_AVAILABLE: {
		code: 'SCL1009',
		message: 'This value of the option is not available yet',
	},
	/**
	 * An element written beside one of the project that shares with it every field of a key none of which can be
	 * changed (the key of a logical node: its class, instance, prefix, device and IED): two such elements in one place
	 * are invalid, whatever is numbered. `meta: { constraint, fields, element: { tagName, id }, collidesWith: { tagName,
	 * id } }` — `element` is the element the operation brings (as the template holds it when refused before any write,
	 * as written otherwise), `collidesWith` the element of the project.
	 */
	IDENTITY_COLLISION: {
		code: 'SCL1010',
		message: 'An element shares with another one in the same place a key that cannot be changed',
	},
	/** A decision is passed for a group the report does not list. `meta: { groupId }` */
	DECISION_UNKNOWN: {
		code: 'SCL1011',
		message: 'A decision concerns a change the report does not list',
	},
	/** A group of the report depends on a group the report does not list. `meta: { groupId, dependencyId }` */
	DECISION_DEPENDENCY_UNKNOWN: {
		code: 'SCL1012',
		message: 'A change depends on a change the report does not list',
	},
	/**
	 * A report is applied to another target than the one it was made for, or carries none (it was not made by
	 * `query.lifecycle.report`). `meta: { field }` — the first that differs: `report` (none), `document`, `source`,
	 * `verb`, `ref`, `anchor`, `scenario`, `targetInstance`, `fileType` (an IED's: the type of file its source is).
	 */
	REPORT_TARGET_MISMATCH: {
		code: 'SCL1013',
		message: 'The report was made for another target',
	},
	/**
	 * A report names an element the document no longer holds: an instance it covers, an element a mapping lands on,
	 * an element a mapping choice names; or a report of a new IED is applied after another IED of its source's lineage came
	 * into the project, placed from it or a copy of one (`kind: 'placed'`, the first such IED). `meta: { element: { tagName, id }, kind: 'instance' | 'mapping' |
	 * 'placed' }`
	 */
	REPORT_STALE: {
		code: 'SCL1014',
		message: 'The report names an element the document no longer holds',
	},
	/**
	 * A fork on an open ISD or ICD document is given a file that is not a version of it: another file (the Headers name
	 * different files, `reason: 'other-file'`, `fileUuid`, `otherFileUuid`), on an ISD the same file holding another IED
	 * (`reason: 'other-ied'`, `iedUuid`, `otherIedUuid`), on an ICD of an edition without file identity another device
	 * (`reason: 'other-device'`, `manufacturer`, `type`, `otherManufacturer`, `otherType`), or an IID of another IED or
	 * device (`other-ied`, `other-device`, `other-name`). `meta: { reason, ... }`: `error.meta.reason` is the word.
	 */
	NOT_A_VERSION_OF_FILE: {
		code: 'SCL1015',
		message: 'The file is not a version of the open file',
	},
	/**
	 * The device file an IED template update reads (an ICD or an IID) holds several IEDs: it carries exactly one.
	 * `meta: { iedNames }`
	 */
	DEVICE_FILE_HOLDS_SEVERAL_IEDS: {
		code: 'SCL1016',
		message: 'The device file holds several IEDs',
	},
	/**
	 * A value a consumer passes in the resolution of `report` or `apply` is outside what its field takes: a decision that
	 * is neither accepted nor skipped, a mapping choice that names no element, an option word that does not exist, or a
	 * field the resolution does not have. Refused before anything is read or written. `meta: { field, value, allowed,
	 * key? }`, `key` the group id or the source id of the entry
	 */
	RESOLUTION_VALUE_INVALID: {
		code: 'SCL1017',
		message: 'The resolution holds a value its field does not take',
	},
	/** The template file holds nothing that can be instantiated, or not the element an SSD operation names. */
	TEMPLATE_ROOT_NOT_FOUND: {
		code: 'SCL2001',
		message: 'The template holds nothing that can be instantiated',
	},
	/** The project has no `Header` to record the source file in. */
	TARGET_HEADER_MISSING: {
		code: 'SCL2002',
		message: 'The project has no Header to record the source file in',
	},
	/**
	 * An SSD file holding several named substations with no `TEMPLATE` above them, none of them chosen. The consumer asks
	 * again naming one of them as `ref`. A scaffolding holding several named units is not ambiguous: it is placed whole.
	 * `meta: { candidates: [{ tagName, id, name, linked }] }` — one per substation, as the template holds it; `linked` is
	 * always empty.
	 */
	SSD_SCOPE_AMBIGUOUS: {
		code: 'SCL2003',
		message:
			'The template holds several elements to instantiate: the one to act on is to be chosen',
	},
	/**
	 * A function extracted as a function template (an FSD whose function has no parent level) holds what a function
	 * template cannot hold: an element at the function's own level, or categories classifying it, which have no level
	 * to sit at. Nothing is written; the caller leaves those sections out or places the function at a level.
	 * `meta: { tags }` — the elements in question, by tag, sorted.
	 */
	FUNCTION_TEMPLATE_CANNOT_HOLD: {
		code: 'SCL2004',
		message: 'A function template cannot hold what the function holds',
	},
	/** The selected source IED describes an implemented device, not a specification. `meta: { ied }` */
	IED_NOT_SPECIFICATION: {
		code: 'SCL2005',
		message: 'The selected IED is not a specification IED',
	},
	/** The target of an IED extraction already holds an IED or a process part (a substation, line or process). */
	EXTRACTION_TARGET_NOT_EMPTY: {
		code: 'SCL2006',
		message: 'The extraction target already holds an IED or a process part',
	},
	/**
	 * An SSD template one of whose levels holds several elements named `TEMPLATE` (two `TEMPLATE` substations in the
	 * file, two `TEMPLATE` voltage levels in a substation, two `TEMPLATE` bays in a voltage level): names are unique
	 * among siblings, so the file is not valid and nothing tells which of them to act on. Nothing is written.
	 * `meta: { parent: { tagName, id, name? }, duplicates: [{ tagName, id, name }] }` — the element holding them (the
	 * file's root for substations), and the elements named `TEMPLATE` there, in document order.
	 */
	SSD_TEMPLATE_NOT_UNIQUE: {
		code: 'SCL2009',
		message: 'A level of the template holds several elements named TEMPLATE',
	},
	/**
	 * An SSD template one of whose levels holds named elements and an element named `TEMPLATE` beside them: nothing tells
	 * whether the scaffolding or the named elements are to be acted on, whatever the consumer names. Nothing is written.
	 * `meta: { parent: { tagName, id, name? }, named: [{ tagName, id, name }], template: { tagName, id, name } }` — the
	 * element holding them (the file's root for substations), the named elements in document order, and the `TEMPLATE`
	 * element.
	 */
	SSD_TEMPLATE_BESIDE_NAMED: {
		code: 'SCL2025',
		message:
			'A level of the template holds named elements and an element named TEMPLATE beside them',
	},
	/**
	 * Decisions given to `apply` that do not name a group the report says waits for one (`requiresDecision`): its
	 * suggested action cannot be written as it is. Nothing is written. `meta: { groupIds }` — every such group left out;
	 * or, for what no group holds (an IED update given no decisions: a change both sides touched, a not-permitted edit
	 * waiting for `takeOver` or `keep`), `meta: { elementIds }`.
	 */
	DECISION_REQUIRED: {
		code: 'SCL2010',
		message: 'A change waits for a decision the decisions do not give',
	},
	/**
	 * A take-over (`Resolution.takeOver`) naming an element the report does not list as keeping a value the project
	 * may set, itself or below it. `meta: { element: { tagName, id } }` — the first one.
	 */
	TAKE_OVER_NOT_OFFERED: {
		code: 'SCL2011',
		message:
			'The element named for a take-over keeps no value, setting or not-permitted edit that can be taken over',
	},
	/**
	 * A keep (`Resolution.keep`) naming an element the report does not list as holding a not-permitted edit, itself or
	 * below it. `meta: { element: { tagName, id } }` — the first one.
	 */
	KEEP_NOT_OFFERED: {
		code: 'SCL2023',
		message: 'The element named to keep holds no not-permitted edit',
	},
	/**
	 * A connection landing or left-out of a placed IED (`connectionLandings`, `leftOut`) the placement cannot apply,
	 * refused before anything is written. `meta: { reason, connection?: { id }, subNetwork?: { tagName, id } | { name } }`
	 * — `reason` one of `CONNECTION_LANDING_REFUSALS`, the rest naming the first refusal in the file's order: the
	 * source connection, the subnetwork it lands on (a project one by its ref, a created one by its name).
	 */
	CONNECTION_LANDING_REFUSED: {
		code: 'SCL2024',
		message: 'A connection landing or left-out cannot be applied',
	},
	/**
	 * An update of an IED the project holds several instances of, `targetInstance` naming none of them: an update changes
	 * the one IED it starts from, never every instance of its template. `meta: { instances: [{ tagName, id }], named?:
	 * { tagName, id }, reason }` — `named` when the consumer named an element that is no instance, `reason` the word
	 * (`no-instance`, `not-an-instance`, `several-instances`, `no-lineage`) of the instance the update lacks.
	 */
	TARGET_INSTANCE_REQUIRED: {
		code: 'SCL2012',
		message: 'The update needs the instance it starts from, among those the project holds',
	},
	/**
	 * Building a specification IED's data model from logical nodes breaks a rule: nothing is written.
	 * `meta: { reason, refusals: [{ reason, ref?, detail }] }` — `reason` is the first refusal's; `refusals` lists every
	 * one, each with the element it is about.
	 */
	SPECIFICATION_BUILD_REFUSED: {
		code: 'SCL2013',
		message: 'The specification IED cannot be built from these logical nodes',
	},
	/**
	 * Staging the ISD of a specification built from logical nodes breaks a rule: nothing is written.
	 * `meta: { reason, stage: 'stageIsd', ref? }`: `target-not-empty`, `lnode-outside-process`, `shell-not-specification`,
	 * `no-lnodes`, `ied-name` or `type-missing` (an LNode naming an LNodeType the project lacks, or a logical node of the
	 * shell IED naming one the shell document lacks); `ref` names the element it is about.
	 */
	SPECIFICATION_STAGE_REFUSED: {
		code: 'SCL2014',
		message: 'The ISD of these logical nodes cannot be staged',
	},
	/** The selected source IED describes a specification, not a real device: a CID is written for a real IED. `meta: { ied }` */
	IED_NOT_IMPLEMENTED: {
		code: 'SCL2015',
		message: 'The selected IED is not a real IED',
	},
	/** The selected IED has no network address (no connection of it holds an address): a CID needs one. `meta: { ied }` */
	IED_NOT_CONNECTED: {
		code: 'SCL2016',
		message: 'The selected IED has no network address',
	},
	/** An SSD extract's IED list names an IED no LNode of the scope is tied to. `meta: { ied }` */
	EXTRACT_IED_NOT_BOUND: {
		code: 'SCL2017',
		message: 'The IED is not tied to an LNode the extract writes',
	},
	/**
	 * A first placement of an IED with `collisions: 'refuse'` under a name another IED of the project holds: the name
	 * the consumer chose, or the file's when it chose none. Nothing is written. `meta: { name }`.
	 */
	IED_NAME_TAKEN: {
		code: 'SCL2018',
		message: 'Another IED of the project holds this name',
	},
	/**
	 * A first placement of an IED under a name no placed IED may take: one the IED name type refuses (empty, the reserved
	 * `None`, a pattern it breaks), or, with `collisions: 'refuse'`, the type name `TEMPLATE`. Nothing is written.
	 * `meta: { name, issue }`, `issue` the step of the IED name type that refused it, or `template`.
	 */
	IED_NAME_INVALID: {
		code: 'SCL2019',
		message: 'This name is no name for a placed IED',
	},
	/**
	 * A binding chosen for an input (`Resolution.inputProposals`) that the report does not offer: the input is none it
	 * proposes, or the element chosen is none it offers for that input. `meta: { input: { id }, candidate?: { tagName,
	 * id } }` — the first one; `candidate` when the input is proposed.
	 */
	INPUT_PROPOSAL_NOT_OFFERED: {
		code: 'SCL2020',
		message: 'The binding chosen for an input is not one the report offers',
	},
	/**
	 * The selected IED may be held only partly: it holds the `fix` or `dataflow` engineering right and its `owner` is absent or
	 * not the project's Header id (another project's IED, received in part). A CID or an IID of it would describe the whole
	 * IED from a part of it. `meta: { ied, engRight, owner?, project? }`: `owner` and `project` when the IED holds an owner.
	 */
	IED_PARTIAL: {
		code: 'SCL2021',
		message: 'The selected IED may be held only partly in this project',
	},
	/**
	 * Decisions given to `apply` that skip a group the report marks `forced` (a removal the device states: an entry of a
	 * data set it fixes, or past the most it may hold): the apply writes it whatever the decisions, so a skip is refused
	 * and nothing is written. `meta: { groupIds }` — every such group skipped.
	 */
	DECISION_FORCED: {
		code: 'SCL2022',
		message:
			'A skip is given for a change the device states, which is written whatever the decisions',
	},
	/**
	 * A signal linked to an element it cannot be implemented by (a `SourceRef` to an `ExtCtrl`).
	 * `meta: { signal: { tagName, id }, implementation: { tagName, id } }`
	 */
	DATAFLOW_LINK_TARGET_MISMATCH: {
		code: 'SCL3001',
		message: 'The signal cannot be implemented by an element of this kind',
	},
	/**
	 * An unsubscribe that would change an IED whose engineering right is `fix` (exported to, or from, another project):
	 * nothing is written. `meta: { reason: 'eng-right-fix', ied: { tagName, id } }`
	 */
	DATAFLOW_UNSUBSCRIBE_REFUSED: {
		code: 'SCL3002',
		message: 'The subscription cannot be ended: its IED may not be changed in this project',
	},
	/**
	 * A subscribe the data or the rights do not allow: nothing is written. `meta: { reason, extRef: { tagName, id } }`,
	 * `reason` one of `eng-right-fix`, `publisher-eng-right-fix`, `poll`, `service-mismatch`, `no-data`,
	 * `not-the-publisher`, `data-not-in-data-set`, `already-bound`, `rpt-enabled-full`.
	 */
	DATAFLOW_SUBSCRIBE_REFUSED: {
		code: 'SCL3003',
		message: 'The ExtRef cannot be subscribed to this control block',
	},
	/**
	 * A commit deletes a record and leaves one of its children in the store without a parent: a bug of a hook that
	 * staged a delete without the subtree. `meta: { record: { tagName, id }, child: { tagName, id } }` — the first
	 * pair found.
	 */
	CHILD_LEFT_BEHIND: {
		code: 'SCL4001',
		message: 'The commit deletes a record and leaves one of its children behind',
	},
	/**
	 * A reference holding a uuid whose own names (or, for a `GSE` / `SMV`, its `ConnectedAP`'s IED), or whose path, a
	 * transaction edited to name no element or several: the commit never drops the uuid an edit leaves unconfirmed.
	 * Removing every name of the pair unbinds it instead. `meta: { reference: { tagName, id }, uuidAttribute, address,
	 * resolved: 'none' | 'several' }`.
	 */
	REFERENCE_NAMES_UNRESOLVED: {
		code: 'SCL4002',
		message: 'The names of a reference holding a uuid name no element, or several',
	},
	/**
	 * A transaction moved a subtree holding what references name by its place and a move does not follow yet: an element
	 * a tuple reference names (a logical node, a logical device, an access point, a control block), one that sits only
	 * below a logical node (a data instance, a data set, an input), or a tuple reference that reads its IED from where it
	 * sits and moves away from it (a GOOSE or sampled value address moved to another connected access point, a served
	 * access point). A logical node or a logical device moved within its IED is followed, unless the logical device goes to
	 * an access point with no connection on the subnetwork of an address it sends. A reference naming its IED outright
	 * (an LNode, a connected access point) moves as it is.
	 * `meta: { moved: { tagName, id }, parent: { tagName, id } }` — the first such move, and the parent it was given; the
	 * commit throws the first, `tx.cleanUp.commitPrune({ collect: true })` lists every one (one per move and cause).
	 */
	MOVE_NOT_FOLLOWED: {
		code: 'SCL4003',
		message: 'The moved element is named by references a move does not follow yet',
	},
	/**
	 * A transaction writes a uuid reference (creates it, gives it a uuid, or changes its data names) that cannot be named
	 * coherently: `data-missing`, it holds an LNode uuid without the data object the registry requires beside it;
	 * `groups-together`, a behaviour variable (`InputVar`, `OutputVar`) holds its data group and its input or output group
	 * at once; `out-of-scope`, a behaviour variable names an element its local path cannot reach (not at or below the
	 * level holding its `BehaviorDescription`); `uuid-unresolved`, an existing path reference whose uuid the transaction
	 * changes to one naming no element of the document (a reference created with such a uuid, a copy's among them, is
	 * not refused; a reference named by a tuple is not checked). `meta: { reference: { tagName, id }, uuidAttribute,
	 * reason }`; for `groups-together`, `uuidAttribute` is the uuid attribute of the group the transaction set last in the
	 * registry's order. The commit throws the first, `tx.cleanUp.commitPrune({ collect: true })` lists every one.
	 */
	REFERENCE_INCOHERENT: {
		code: 'SCL4004',
		message: 'A uuid reference the transaction writes cannot be named coherently',
	},
	/**
	 * A transaction writes inside an IED with the `fix` engineering right (another project's IED, or one checked out):
	 * such an IED is never written. An IED fix both before and after the transaction is guarded; taking it out of the
	 * fix right, putting it in, or deleting it whole is not refused. The engine's own cascades leave such an IED as it is
	 * and list it. `meta: { ied: { tagName, id, name }, record: { tagName, id }, status }` — the first write in log
	 * order; the commit throws it, `tx.cleanUp.commitPrune({ collect: true })` lists every one.
	 */
	IED_FIXED_WRITTEN: {
		code: 'SCL4005',
		message: 'The transaction writes inside an IED with the fix engineering right',
	},
	/**
	 * A transaction writes inside an IED received from another project with the `dataflow` engineering right (its
	 * `owner` names another project's Header id, read on the IED as it was before the transaction, and it keeps the
	 * `dataflow` right after it) a write that is none of the importing project's dataflow actions: registering its own
	 * IEDs in free control block instances, adding data sets, control blocks and entries within the IED's Services,
	 * changing a data set whose clients are all its own, adding or binding inputs from its own IEDs, clearing any input
	 * whatever it read, setting a supervision's control block reference to its own IEDs' control blocks or clearing it
	 * whatever it named.
	 * Taking the IED out of the right, putting it in, or deleting it whole is not refused; the engine's own cascades
	 * leave the other writes out and list them. `meta: { ied: { tagName, id, name }, record: { tagName, id }, status,
	 * reason }`, `reason` one of `not-a-dataflow-action`, `over-capability`, `data-set-client-of-other-project`,
	 * `source-of-other-project`, `owner-changed` (the IED's `owner` set or removed) — the first write in log order;
	 * the commit throws it, `tx.cleanUp.commitPrune({ collect: true })` lists every one.
	 */
	IED_DATAFLOW_WRITTEN: {
		code: 'SCL4006',
		message:
			'The transaction writes inside an IED received with the dataflow engineering right what is no dataflow action of this project',
	},
	/**
	 * A transaction writes an LN link of an IED received from another project with the `fix` or `dataflow` engineering
	 * right (its `owner` names another project's Header id): an LNode bound to it, by its `iedName` or by its `lnUuid`
	 * naming one of its logical nodes, created, deleted, changed (anything under it included), rebound away from it, or
	 * bound to it. The links between a received IED's logical nodes and the substation are fixed for the importing
	 * project; it binds LNodes to its own IEDs only. Deleting the IED whole, or taking it out of the right, is not
	 * refused; the engine's own cascades leave such an LNode as it is and list it. `meta: { ied: { tagName, id, name },
	 * record: { tagName, id }, status }` — the first write in log order (an LNode created or deleted with what it holds
	 * is named once, by the LNode); the commit throws it, `tx.cleanUp.commitPrune({ collect: true })` lists every one.
	 */
	LNODE_BINDING_FIXED: {
		code: 'SCL4007',
		message: 'The transaction writes an LN link of an IED received from another project',
	},
	/**
	 * A transaction writes the addresses of an IED received from another project with the `fix` or `dataflow`
	 * engineering right: a ConnectedAP naming it, by its `iedName` or by its `apUuid` naming one of its access points,
	 * created, deleted or changed, or anything under it. The one address the importing project adds there is the GSE or
	 * SMV of a control block of a received `dataflow` IED that has none yet (no GSE or SMV of the same `ldInst` and
	 * `cbName` under any of the IED's ConnectedAPs), under the ConnectedAP of the access point serving that control
	 * block's logical device or of one whose ServerAt names it, created with what it holds. Deleting the IED whole, or taking it out of the right, is not
	 * refused; the engine's own cascades leave its addresses as they are and list them. `meta: { ied: { tagName, id,
	 * name }, record: { tagName, id }, status }` — the first write in log order (an element created or deleted with what
	 * it holds is named once, by that element); the commit throws it, `tx.cleanUp.commitPrune({ collect: true })` lists
	 * every one.
	 */
	RECEIVED_IED_ADDRESS_WRITTEN: {
		code: 'SCL4008',
		message: 'The transaction writes the addresses of an IED received from another project',
	},
})
