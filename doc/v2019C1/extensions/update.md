---
title: Update
---

# Update

Update reconciles a project against a **newer version of a template** it was built from. The lifecycle surface exposes three explicit operations via `scenario`. **`instantiate`** places a new instance (duplicates allowed). The two **Update** modes reconcile onto an existing target instead of duplicating: **`template`** reconciles a newer _template_ onto its instance(s) (matched by `templateUuid`, lineage stamped), and **`fork`** reconciles a newer _revision of the same file_ onto the prior revision, keeping identity (matched by `uuid`, no re-stamp). With `template` and no instance yet, it falls back to the first-time instantiate.

```ts
// apply
tx.lifecycle.update.fsd(...)
tx.lifecycle.update.asd(...)
// preview (read-only) — returns a DiffReport with the fast/full classification
doc.query.lifecycle.report(...)
```

::: info Engine primitives stay internal
The `reconcile` / `diff` primitives below (in `extensions/lifecycle/engine`) are **internal** building blocks the registered verbs are built on; consumers import them directly only when composing new verbs.
:::

## Two-track surface — `report` + `apply`

The verb-agnostic surface is the recommended consumer entry point. **Dialecte decides the track**, the consumer never picks it: ask for a report, then apply.

```ts
query.lifecycle.report({ verb, scenario, sourceQuery, baseQuery?, ref, anchor, resolution?, decisionPolicy? }) // -> DiffReport { target, decisionPolicy, instances, needsDecisions, summary, mappings, templateInstances, offLevel?, revisionBase? }
tx.lifecycle.apply({ verb, scenario, sourceQuery, baseQuery?, ref, anchor, report, resolution? }) // -> ApplyResult { report, instances }
```

Given a `baseQuery` on an IED update, each IED's instance also carries `templateBase`, what its base was compared with:
see [The base of an IED update](#the-base-of-an-ied-update).

The parameter types are exported as `LifecycleReportParams` (`LifecycleTarget & { resolution?, decisionPolicy? }`), `LifecycleApplyParams` and `Resolution`; `LifecycleTarget` is a verb arm (`LifecycleVerbTarget`) and a scenario arm (`LifecycleRevisionBase`): `scenario: 'fork'` takes `baseQuery`, and so does an IED update from an ICD (`verb: 'ied'`, `scenario: 'template'`).

- `verb`: `'fsd'` (then `ref` is a `Function` or a `FunctionTemplate` — `FsdFunctionRef` —, or a `SubFunction` for a copy), `'asd'` (then `ref` is an `Application`), `'ssd'` (then `ref` is the topology scope, `Substation`/`VoltageLevel`/`Bay` — see [the note below](#tx-lifecycle-update-ssd)), or `'ied'` (then `ref` is an `IED` and `anchor` the project's `SCL` — see [An IED](#an-ied-—-verb-ied)) — the **layer**;
- `scenario`: `'instantiate'` | `'copy'` | `'template'` | `'fork'` — the **operation** (see below). When none is given, an ICD's IED follows `query.lifecycle.scenarioOf` (into a project, or onto an open ISD): `'instantiate'` (a new IED) with no `targetInstance`, `'template'` (the update of the IED it names) with one; any other target defaults to `'template'`. The report records the operation it ran (`report.target.scenario`), and `apply` runs it; `tx.lifecycle.update.ied`, the `template` update, refuses a report made for another operation with `REPORT_TARGET_MISMATCH` (`meta: { field: 'scenario' }`). The target is read before the base is checked: a source of an extension the operation does not read is refused with `OPTION_NOT_AVAILABLE` before a base given to a scenario that takes none (`REVISION_BASE_WITHOUT_FORK`). `'template'` and `'fork'` are the two **Update** modes (`UpdateMode`); `'copy'` copies a Function, a SubFunction or an Application (see [a copy](#a-copy-inside-one-document-—-scenario-copy));
- `anchor`: the target parent the instance lives under / is placed into.
- `baseQuery`: for a `fork` only, the **previous revision** of the file — the one the project was forked from. An element the project holds that the newer revision lacks is removed when the previous revision held it, and is the project's own otherwise (see [the fork](#scenario-—-instantiate-vs-template-vs-fork)). `report` and `apply` each read it once. Refused with `REVISION_BASE_OTHER_FILE` when its `Header` names another file than the newer revision's (both carry a `uuid`, and they differ); another scenario given one is refused with `REVISION_BASE_WITHOUT_FORK`.
- `baseQuery` on an IED update (`verb: 'ied'`, `scenario: 'template'`; for an ICD, name the update: with no scenario and no `targetInstance` an ICD places a new IED, and a base is refused with `REVISION_BASE_WITHOUT_FORK`): the **previous version of the ICD** the IED of the project was placed from, which makes the update three-way. The base must be the same device as the source (its IED's `Header` file, else its device identity, matches the source's), else the update is refused with `REVISION_BASE_OTHER_FILE` (`reason: 'template-base'`). The project's elements pair with the base by lineage (`templateUuid`), else by key; the base's pair with the source's by `uuid`, else by key. What the project left as the base has it follows the source; what the source drops while the project changed inside is listed `removed-but-changed`; what the project deleted while the source changed inside is listed `deleted-but-changed`. Both wait for a decision (suggested action `skip`): `apply` refuses decisions that leave one out (`DECISION_REQUIRED`), and `tx.lifecycle.update.ied` given no report and no decisions refuses an undecided one too. What the project deleted and the source left unchanged stays deleted and is not listed. These element rules also reach elements the device owns until the ownership classifier lands. The base is also checked against what the IED records (see [The base of an IED update](#the-base-of-an-ied-update)); `report.revisionBase` stays undefined for it, the instance's `templateBase` says what it was compared with. The consumer loads the whole previous file and keeps that document from `report` to `apply`: `apply` and `update.ied` given a report refuse another base document than the report was made with (`REPORT_TARGET_MISMATCH`, `field: 'base'`).
- `decisionPolicy` (`report` only, type `DecisionPolicy`): how the report's changes are decided. `'default'` (when absent): each group takes its suggested action unless it waits for a decision of its own. `'every-change'`: no change takes a default, every group waits for an explicit decision (`requiresDecision: 'no-default'`, a group already waiting keeps its reason; suggested `skip`), and the report needs decisions even for a first placement. The report records the policy it ran (`report.decisionPolicy`); `apply` enforces the report's: decisions that do not name every group are refused with `DECISION_REQUIRED` (`meta: { groupIds }`), nothing written. A policy the engine does not offer (a report read back from a file) is refused with `OPTION_NOT_AVAILABLE` (`meta: { option: 'decisionPolicy', value }`).
- `resolution`: what the consumer resolved, as one object — `{ decisions?, mappings?, keepNameTypesFrom?, boundLogicalNodeTypes?, referencesByName?, sharedFunctions?, consumerManagedTags?, afterApply? }` (type `Resolution`). `apply` reads all of it but `boundLogicalNodeTypes` and `consumerManagedTags`; `report` reads `mappings`, `boundLogicalNodeTypes`, `referencesByName`, `sharedFunctions` and `consumerManagedTags`, so the report is re-derived from the consumer's choices and shows their consequence:
  - `decisions`: accept / skip (and edited values) per decision group — see [Decision groups](#decision-groups-full-track);
  - `mappings`: where a shared element lands, per source element — see [Shared-element mappings](#shared-element-mappings);
  - `keepNameTypesFrom`: on a type-dedup name clash, which side keeps the type name — `'target'` (default, destination is the naming authority) or `'source'` (the incoming template);
  - `boundLogicalNodeTypes`: whether an `LNode` bound to an IED takes the type a newer template gives it — `'follow'` (default) or `'keep'` (`BoundLogicalNodeTypes`, see [the bound `LNode`](#decision-groups-full-track)). `apply` writes the type changes the report lists, so the report alone reads it;
  - `referencesByName`: whether a reference of the project whose uuids disagree with the template's pairs with it by the names of what both name — `'never'` (default) or `'placeholders'` (`ReferencesByName`, see [Child matching](#child-matching-—-one-shared-matcher)). `report` and `apply` read it alike;
  - `sharedFunctions`: whether a first placement of an application stands on a function the level already holds for another application, with an identical template reference — `'clone'` (default) or `'merge'` (`SharedFunctions`, see [functions applications share](./instantiate#functions-applications-share)), for `verb: 'asd'`. `report` and `apply` read it alike;
  - `consumerManagedTags`: the element tags the consumer creates on instances and maintains itself, any tag of the schema (default none; `readonly Scl.ElementsOf[]`). An instance element of such a tag that the template does not know is not listed as the project's own (`target-only`), whatever the report says of it otherwise, and `apply` writes what the report lists, so nothing for it. Without the option, a `FunctionRole` or a `FunctionRoleContent` an instance holds without the template's lineage is the project's own like any other element: listed `target-only`, kept unless its removal is accepted. The option hides only what is known not to be the template's: an element the template holds, and one that may be the template's own the newer revision dropped, are listed as for any tag — an element carrying the template's lineage (a level of the unit), and, in a fork given no previous revision, any element carrying a uuid (nothing tells there an element the consumer added from one the newer revision dropped; given the previous revision, `baseQuery`, an element it did not hold is hidden). The tags are not inherited: naming `FunctionRole` leaves a `FunctionRoleContent` the project added inside a role of the template listed. The report reads the option once for every diff it makes;
  - `takeOver`: the values of an IED the project keeps that the consumer takes the template's for: `'all'` (every one the update keeps), or a list of `{ element }` (type `TakeOver`), each the project's `Val` holding one, or an `IED` or an element inside it (every one below it) — type `TakeOvers`, see [values of an IED](#values-of-an-ied-the-project-may-set). `report` lists each as a change, in a group decided as any. Naming an element that keeps no such value (nor a not-permitted edit waiting for it, see [not-permitted edits](#edits-of-the-device-s-parts-not-permitted)), itself or below it, is refused with `TAKE_OVER_NOT_OFFERED`;
  - `notPermitted`: what an IED update given its base does with a project edit of a part only the device's tool may change (type `NotPermittedRule`): `'apply'` (default) writes the device file's value and lists the change `notPermitted: true`; `'decide'` keeps the project's and lists it undecided until `takeOver` or `keep` names it — see [not-permitted edits](#edits-of-the-device-s-parts-not-permitted);
  - `keep`: the not-permitted edits the consumer keeps against the device file's, under `notPermitted: 'decide'`: `'all'`, or a list of `{ element }` (type `Keep`), each the project's `Val`, attribute owner or element holding one, or an `IED` or an element inside it. Naming an element holding no not-permitted edit, itself or below it, is refused with `KEEP_NOT_OFFERED`. Given the base, a settable value or a shared attribute (a control block or logical node setting) that both sides changed differently is a conflict the consumer may `keep` or `takeOver` the same way;
  - `afterApply`: the consumer's own step, run once after the apply — see [below](#the-consumer-s-step-after-the-apply-—-resolution-afterapply).
  - A value a field does not take is refused up front, by `report` and by `apply`, before anything is read or written (`RESOLUTION_VALUE_INVALID`, `meta`: `field`, `value`, `allowed`): a field name the resolution does not have, a word outside the ones listed above (`referencesByName: 'nevr'`), `decisions` or `mappings` that are not a map, a decision that is none of `'accept'`, `'skip'`, `{ action, values? }`, a mapping that is neither `{ existing }` nor `{ create }`, `takeOver` or `keep` that is neither `'all'` nor a list of `{ element }`. Such a value was read as the default, or crashed, before. An absent resolution, and a field set to `undefined`, are as if not given.

**A report is applied to the target it was made for.** `report` writes what it was made for on `report.target`
(`ReportTarget`: the record ids of the project and the template documents, `verb`, `ref`, `anchor` as `{ tagName,
id }`, `scenario` — the operation it ran, `'template'` when none was asked for, but for an ICD's IED the one
`query.lifecycle.scenarioOf` gives (`'instantiate'` with no `targetInstance`) —, `targetInstance` when one was, and for an
IED `fileType`, the type of file its source is, and `placedFrom` for an ICD's IED placed with no scenario: the record ids
of the IEDs the project held placed from its source). `apply` compares it
with what it is asked for and, whatever the track and before anything is written, refuses:

- a report made for another target, or carrying none, with `REPORT_TARGET_MISMATCH` (`meta: { field }`; `base` when the apply is given another base document than the report was made with, or one where the report had none; the first
  field that differs, `'report'` when there is no target);
- a report naming an element the document no longer holds — an instance it covers (`templateInstances`), the
  element a mapping lands on, the element a mapping choice names — with `REPORT_STALE` (`meta: { element, kind:
  'instance' | 'mapping' }`): the project changed since, report again;
- a report of a new IED (an ICD placed with no scenario: `report.target.placedFrom` lists the IEDs already placed from
  its source) applied after another IED of its lineage came into the project — the same report applied twice,
  another report of it applied first, or a copy of an IED placed from it — with `REPORT_STALE` (`meta: { element, kind: 'placed' }`, the first such IED).

A report applied a second time stays safe: a first placement finds its instance and writes nothing more (an ICD's new
IED reported with no scenario is refused `REPORT_STALE`), an update finds nothing left to change. A report made with
`scenario: 'instantiate'` given is the exception: it places a new IED each time it is applied. Applied again, it
places the IED under the source name numbered (`TEMPLATE_1` for `TEMPLATE`) with the default `collisions`, and is
refused with `IED_NAME_TAKEN` under `collisions: 'refuse'`.

**An FSD whose function is a `FunctionTemplate`.** A function template has no parent level: it is placed where the consumer starts from, whichever level that is, as a `Function` — a `SubFunction` under a function or a subfunction — and each `SubFunctionTemplate` it holds as a `SubFunction`. Every element inside it takes the namespace the schema declares for it where it now sits. The instance carries the template's lineage, and an update finds it and reconciles it like any function.

### An IED — `verb: 'ied'`

`report({ verb: 'ied', sourceQuery, ref, anchor, targetInstance?, collisions? })` answers what placing the IED `ref` of a source file
in the project would add, or what a newer revision of its template changes in the IED of the project placed from it,
`anchor` being the project's `SCL` root.

**First placement.** When the project holds no IED placed from it (or `scenario: 'instantiate'`): one instance with no
root in the project (`rootRef` undefined), every element of the IED `added` — the `IEDSourceFiles` of an ISD among
them —, on the fast track (`needsDecisions: false`) when the IED's name may be placed: numbered where another IED of the
project holds it (`collisions: 'number'`, the default of a placement stamping the template's identity). With
`collisions: 'refuse'` (the default of a fork), a name another IED holds puts the IED's group on the full track
(`requiresDecision: 'name-taken'`, `needsName: { taken, proposal }`, the proposal being the name numbering would write),
and so does the type name `TEMPLATE` (`requiresDecision: 'name-template'`, the first numbered name free proposed): the
apply places the IED under the name the decision gives (`values.name`), refusing a name the project holds
(`IED_NAME_TAKEN`) or no IED may take (`IED_NAME_INVALID`). The report records the collisions it was made with
(`report.target.collisions`): an apply asking for others is refused (`REPORT_TARGET_MISMATCH`). What its
access points' `ConnectedAP`s add to the project's `Communication` rides the IED's group as companions (see
[`instantiate.ied`](./instantiate#ied)). The specification the file carries beside its IED (its substation section)
follows, reported as an SSD's first placement: where each level lands (`report.mappings`, a level the project holds
several of puts the report on the full track until the consumer chooses), the functions and `LNode`s it adds, each in its
own group. A placement made earlier from the same template leaves what it placed alone: the specification is placed
again as a new instance.

**Update** (`scenario: 'template'`, the default, but for an ICD named only by a `targetInstance`). An IED is updated from a template ISD or from a device's ICD. The
report is the update of one IED of the project: one instance rooted at it, its tree compared with the source's.
`ReportInstance.correlation` says how that IED was found (and, given a `baseQuery`, `ReportInstance.templateBase` what
its base was compared with: see [The base of an IED update](#the-base-of-an-ied-update)):

- `lineage`: the IED carries the source IED's uuid as its `templateUuid`. `targetInstance` names it, required when the
  project holds several; the only one when it holds one.
- `name`: an IID whose IED carries another uuid than the IED `targetInstance` names, of its name and device (see An IED from an
  IID below): read as `started-from`.
- `started-from`: no IED carries it, as when an ICD without uuids is imported again (each import gives its elements
  other uuids). The update starts from the IED `targetInstance` names, when it is a real IED (its own `IEDSourceFiles`
  list an ICD or an IID), lists a file of the source's type, and carries a `templateUuid`. Its elements pair with the
  source's by their keys (a logical device by `inst`, a logical node by `prefix` + `lnClass` + `inst`, a data set or a
  control block by `name`, an input by its internal address); the report says so once, with the warning
  `keys-paired` (`count`, and the `twins` paired in order among siblings of one key). The IED itself is the source
  IED's counterpart: never removed. Two IEDs placed from one ICD are each updated from one opened newer version, never
  found by name. Only an ICD source starts an update this way.
- Otherwise refused with `TARGET_INSTANCE_REQUIRED` (`meta: { instances }`, or `meta: { instances, named }` naming an
  element it does not update, `instances` empty when the project holds none placed from the source). A real IED of the
  file's type that carries no `templateUuid` (a copy of the device) is refused with reason `no-lineage`; `scenarioOf`
  tells the reasons apart. No other IED is changed.
- Under an IED started from, an element the project made (no `templateUuid`) never pairs with a source element by key:
  the source element is added beside it. A logical node the project made that holds the key of one the source adds
  (`prefix`, `lnClass`, `inst`; an absent `prefix` is `""`) gives way: the device file names its logical nodes, the
  system tool chose this one's number, so the project's takes the next free `inst` of its prefix and class in its
  logical device. The report lists it in the group of the added logical node (a `modified` companion, its `inst`
  change in `attributeChanges`, `givesWayTo` naming the source node), written with that group; what names it by name
  follows the new name (object reference values included).
  Given a base, an IED found by lineage (not started from) gives way the same: the walk adds what the base does not
  pair, so the project's logical node holding that key takes the next free `inst` instead of colliding. The
  specification beside the IED is judged by lineage under a base, not paired with it: an element the project made in it
  (no `templateUuid`) is the project's own and stays.
- The IED keeps its project name and its identity; a logical node the revision gains is added, one it drops removed —
  the `LNode`s bound to it are released at the commit (`iedName` back to its specification, else `None`); a logical node
  whose type changes follows the template's type, and a data instance (`DOI`, `SDI`, `DAI`) naming data the template's
  type no longer holds goes (listed removed in the logical node's group). The `LNode`s released are listed on the
  removal's group (`sideEffects`, `cleared`). An input or output the project bound to a source keeps it (its source
  attributes listed as kept, reason `data-flow`). Values, data set order, take-overs and the
  references to deleted data are decided as for any IED (see [Decision groups](#decision-groups-full-track)).
- The IED's `engRight` and `owner` are the project's state, never taken from the file. An IED holding the `fix` or the
  `dataflow` right is frozen in the project: its update is refused before anything is reported or written, with
  `OPTION_NOT_AVAILABLE` (reason `ied-frozen`, `meta: { option: 'engRight', value }`), by `scenarioOf`, `report`,
  `apply` and `update.ied` alike.
- What the system tool gives the IED stays the project's: the `ldName` of its logical devices when the file's IED lets
  the system tool name them (`Services/ConfLdName`; without it the name follows the file), and the edition of its first
  device file (`originalSclVersion`, `originalSclRevision`, `originalSclRelease`) when the file's IED states none. A
  file stating its edition is followed. Nothing is listed for them.
- An update started from the IED `targetInstance` names, from a file whose IED names another manufacturer or product
  type, is reported with the warning `device-identity-differs` (`instance`, and `manufacturer` / `type` as
  `{ before, after }`): nothing proves the file a version of that device.
- An access point, a logical device or a logical node whose parent stays is decided in a group of its own, even when the
  IED's own attributes change.
- What its access points gained connects under the project's subnetworks, by the access point and the subnetwork, as
  `connectionLandings` and `leftOut` say (see [`instantiate.ied`](./instantiate#ied); a landing the file cannot have is
  refused with `CONNECTION_LANDING_REFUSED` at the entry):
  - a connection the project already holds for an access point (the same access point under the subnetwork its own pairs
    with by lineage, else by name, or, with one connection each side, under any subnetwork) takes what the new version
    adds in it and is never added twice; a landing or a left-out naming it changes nothing, and the report warns
    `connection-landing-ignored` (`option: 'landing' | 'left-out'`, `reason: 'already-connected'`);
  - a connection of an access point the IED holds that no connection of it matches (the access point is connected
    nowhere, or elsewhere) is a group of its own, suggested accept, written only when accepted and not in `leftOut`;
  - a connection of an access point the update adds rides the group that adds the access point: it is written when
    that group is, and never when the access point is skipped.
  - what the new version adds inside a connection the project holds (a `GSE`, an `SMV`, a `P`, an address) is a change of
    its own, in a group of its own, suggested accept, skippable by its decision, whether or not the IED itself changed;
    a skipped addition is not written, the held connection having one writer. A `GSE` or an `SMV` depends on the group
    adding its control block: accepting it with that group skipped is refused with `DECISION_DEPENDENCY_SKIPPED`. The
    reverse is valid: the control block alone is written.

  A subnetwork's own settings (its bit rate, text, private data) are the project's, never taken over, and the project's
  addresses are kept (an IED from its IID lists an address it gives otherwise: see below).

- An object reference value the update adds, or one the consumer takes over, naming one of the IED's logical devices by
  the source's IED name (`TEMPLATE` in an ICD, `SPECIFICATION` in a template ISD) is written naming it by the IED's
  project name, when the system tool maintains it (`ObjRef`, `valImport` true). The report lists the source's value as
  the file holds it. A value the project held is left as it is.
- `apply` writes what the report lists and records the revision in the IED's `IEDSourceFiles` when any group of the
  IED or of its specification is accepted; an IED started from then takes the source IED's uuid as its `templateUuid`,
  so the next update from the same document finds it by lineage. Nothing is recorded at the project's header. `afterApply` receives the IED in
  `instances.ieds`, `reconciled`.

**Its specification.** The specification an ISD carries beside its IED (its substation section) is updated with it, in
the same report and the same apply: its instances follow the IED's, decided group by group as an SSD's update is (see
[Decision groups](#decision-groups-full-track) and [Multiple instances of one template](#multiple-instances-of-one-template)).

- The specification of the IED is what is specified on it: the `LNode`s whose `LNodeSpecNaming` names it (an `LNode`
  keeps it when the project binds it to another IED), the functions holding them and the applications composing only
  those functions, the bay holding them. Another IED placed from the same template keeps its own, whether it sits on the same bay or on its own. A
  function or application holding no `LNode` of the IED is the IED's when that bay holds one copy of it specified on no
  IED; with several (the template placed twice on one bay), none is updated and the report warns of each
  (`specification-instance-unresolved`, `source`: the template's element); with only another IED's, it is left alone.
- On a bay the template's bay was mapped onto (it carries no lineage of it), a function of the specification the
  revision no longer holds is listed as the project's own (`target-only`, kept unless its removal is accepted): nothing
  tells it from a function another file placed there. On a bay the placement created, it is `removed`.
- What the revision gains is placed once, in the bay the template puts it. A template on several bays (its voltage
  level holding them) places it in its own bay. A specification the project spread over several bays: in the bay
  carrying the template bay's lineage, else in the only one carrying none (the one the template's bay was mapped onto);
  lineage decides, never a count. When neither singles out one bay, it is not placed and the report warns
  (`specification-instance-unresolved`).
- A specification the project moved off any bay (its functions under the voltage level itself) is updated where it sits:
  what the revision gains is not placed, and what it drops is not found (nothing is removed).
- What the revision drops goes, what it gains is added, names and values the project set are kept. An `LNode` the
  revision gains is bound to the IED updated, to the logical node the update gives it when the IED gains one: its group
  depends on that logical node's, so accepting it with the logical node skipped is refused
  (`DECISION_DEPENDENCY_SKIPPED`). The `IED` and logical device a specified naming names are the project's (the commit
  writes them from the IED it is bound to).
- A removal deleting an `LNode` the project bound to another IED waits for a decision (`requiresDecision:
  'unbinds-another-ied'`, suggested `skip`): accepted, it goes with that binding, nothing in the other IED changing;
  skipped, it stays. `tx.lifecycle.update.ied` given no report writes everything the revision brings, such a removal
  included: run `query.lifecycle.report` first to decide it.
- An IED the project holds no specification of (placed before its file carried one, or with it left out) is offered its
  specification as a first placement (`report.mappings` for its levels), bound to the IED updated; skipping its groups
  writes nothing.

**A change to another IED waits for a decision.** What accepting a group would change in another IED is listed in
`report.otherIedImpacts` before the decision
(`{ ied, iedRef?, element, effect: 'deleted' | 'cleared' | 'renamed', groupId, kept? }`, type `OtherIedImpact`),
once per group bringing it. `ied` is the name of the IED; `iedRef` is that IED of the project, found without
another read per instance, and is absent when the name an element is bound to names no IED of the project:

- `deleted`: an input of it naming what the update removes, holding no internal address;
- `cleared`: an input naming what the update removes, its source cleared and its internal address kept; an input
  subscribed through a control block of the updated IED to data no entry of it sends any more (each entry sending it
  removed, or the project's own whose removal is offered), its control block cleared and its data source kept, listed
  under each group removing one of those entries and cleared once all are accepted;
- `renamed`: a reference whose names follow an element the update renames, or moves. A function or an application of
  the IED's specification the update moves to another level counts too: an input or an output of the substation
  (`SourceRef`, `ControlRef`, ...) naming it, or what it holds, by a full path is listed under the IED its `LNode` is
  bound to, else the one it is specified on (`LNodeSpecNaming`); one of the updated IED's own specification is not
  another IED's, and is not listed.

An access point rename in an IED update is followed only in a fork, whose document holds one IED, so no other IED's references are impacted.

An IED with the `fix` engineering right (another project's, or checked out) is never written: what the update would
change there is listed with `kept: 'eng-right-fix'`, left as it is whatever the decisions, and makes no group wait; its
references keep naming what the update removes, retypes or renames. The removal's `sideEffects` list it the same way.
An IED received from another project with the `dataflow` right takes only this project's dataflow actions: a deletion
or a cleared input there that is none of them (see `IED_DATAFLOW_WRITTEN`) is listed with `kept: 'eng-right-dataflow'`
and left as it is in the same way.
Each cascade reads the fix right as the transaction stands when it runs: a write made before the transaction changes
an IED's `engRight` follows the right as it was then.

The group bringing it waits for a decision (`requiresDecision: 'changes-another-ied'`, a reference to deleted data
keeping `names-deleted-data`), suggested `skip`, and the report needs decisions. The subscription bookkeeping the commit
does once an input of another IED loses its subscription (the registration of that IED on the control block, the value
of its supervision logical node) is not an impact: it is listed in `report.implementationConflicts.lost`, never
decided (see [What an IED update loses](#what-an-ied-update-loses)). Accepted, the change is written with
that cleanup in the other IED, which records the project file it now requires (`MinRequestedSCDFiles`) as any edit of an
IED does; skipped, the other IED stays as it is. A group depending on a skipped one cannot be accepted
(`DECISION_DEPENDENCY_SKIPPED`).

**Refused.**

- `report.target.fileType` is the type of file the source is, read from its document's extension: `.isd` → `ISD`,
  `.icd` → `ICD`, `.iid` → `IID`, `.scd`, `.xml` or none → `SCD`. Another extension is refused with `OPTION_NOT_AVAILABLE`
  (`meta: { option: 'sourceExtension', value }`) before anything is diffed.
- The IED of a template ISD or of an ICD is placed as a new IED, the IED of an instance file — an ISD whose IED is
  not named `SPECIFICATION`, or an IID — as a fork keeping its identity (an IID's, see
  [`instantiate.ied`](./instantiate#ied)). An IED read from an SCD is refused with `OPTION_NOT_AVAILABLE`
  (`meta: { option: 'source', value: 'scd' }`), an instance file's IED in another scenario with `value: 'isd-instance'`
  or `'iid'`, and a fork whose IED or what it places with it (an ISD's specification, an IID's connections) the project
  holds an element of by its uuid with `meta: { option: 'scenario', value: 'fork', held: { tagName, path } }` (`held`:
  the project's element holding the uuid).
- `scenario: 'fork'` finding the IED in a project by its own `uuid` is refused with `OPTION_NOT_AVAILABLE`
  (`meta: { option: 'scenario', value: 'fork' }`). `'instantiate'` places a new IED whatever the project holds.
- **Another version of an open ISD.** A fork whose target is an ISD document holding the source IED's `uuid` (the
  version check passed: the same file, a version of it) is the **update** of that IED, not a placement (`targetInstance`
  is not read: an ISD holds one IED). Its elements pair by `uuid`, so a rename is one change; names and values follow the
  other version (a value the project may set included); an element only in the open ISD is its own (`target-only`,
  kept unless its removal is accepted; with no report, kept). Nothing is written in the `Header` and no file is recorded
  in `IEDSourceFiles`. The `Communication` section is the file's own: it is reported as an instance of its own, paired by
  `uuid` (an address changed is `modified P`, a bit rate gained `added BitRate`, a subnetwork or a connection only in
  the open ISD `target-only`), and written as its groups decide; an open ISD without one takes the other version's
  through the placement of the IED's connections. The specification beside the IED (its functions, applications and
  `LNode`s, told by their specified naming as in a template update) is reported and written with it, its instances after
  the IED's and the Communication's, paired by `uuid`: a function or an application only in the open ISD is
  `target-only`, kept by default; a type the IED and the specification's `LNode`s share follows the other version where
  it is, under its id; an `LNode` the other version specifies otherwise takes its specified naming (`modified
  LNodeSpecNaming`). An open ISD holding no specification takes the other version's as a fork places it, its uuids
  kept and no lineage stamped.
- **Another version of an open ICD.** On an open ICD, every update of its IED is a `fork` (the open ICD's IED is the
  vendor's own: no template placed it). The other file is a version of it when, both editions giving the file its own
  identity (2007 C 5 on), their `Header`s name the same file, else `NOT_A_VERSION_OF_FILE` (`other-file`). An older
  edition's `Header` uuid is minted on import and is no identity: the files are then compared by device, the same
  manufacturer and type of their IED with at least one given (an ICD file of another device is `other-device`), and the
  report warns `version-not-proven` (`instance`, `manufacturer?`, `type?`: several ICD files may describe one device
  type). The IED's uuid is not compared: an ICD holds exactly one IED, so its root is the open ICD's IED, found by the
  other IED's uuid, else by its name, else the only one (`correlation: 'started-from'` when no uuid pairs them), and the
  elements below pair by `uuid`, else by their keys. The `Communication` is the file's own as for an ISD, its
  `SubNetwork` paired by name when it carries no uuid (an ICD's has none) and its connections following the IED's access
  points as the update paired them: one subnetwork and one connection remain. A process part the other file holds
  (`Substation`, `Process`, `Line`) is not placed: the report warns `process-section-not-placed`. A reference naming an
  element the update paired under another uuid keeps the open element. The consumer asks for every change to be decided
  with `decisionPolicy: 'every-change'`, as for any report. Placing the IED of an ICD into an open ICD (no
  `targetInstance`) is refused with `OPTION_NOT_AVAILABLE` (`reason: 'target-holds-one-ied'`, `meta: { option:
  'target', value: 'icd' }`): an ICD holds exactly one IED.
- **An IED from an IID.** An IID is the file of one IED of a project. Given a `targetInstance` on a project (no ISD nor
  ICD open), it updates that IED as a `fork`: the IID is checked to be that IED's file. The same IED uuid and name is
  `correlation: 'lineage'`; the same uuid under another name is refused `other-name` (an IID never renames the IED).
  Another uuid (the file lost its uuids, its import derives them from its content, or another project gave it its own)
  is `correlation: 'name'` when no other IED of the project carries the IID's uuid, the names are equal and the device
  too (manufacturer and type equal, at least one given): it reads as `started-from` (the IED held, its elements paired
  by their keys), and the project's uuids are kept. Otherwise `NOT_A_VERSION_OF_FILE`: `other-ied` (`iedUuid`,
  `otherIedUuid`), `other-name` (`iedName`, `otherIedName`), `other-device` (`manufacturer`, `type`,
  `otherManufacturer`, `otherType`, each when given); a `targetInstance` naming no IED is `TARGET_INSTANCE_REQUIRED`
  (`not-an-instance`). The changes are listed and decided as any fork's: no policy is forced
  (`decisionPolicy: 'every-change'` is the consumer's choice), an element the IID lacks is `target-only`, a binding to
  an IED the project lacks is listed as any change, never cut. An update from an IID records the file in the IED's
  `IEDSourceFiles`, last, when it brings a change (an update that changes nothing, applied from its report, records
  nothing; a direct update given no report always records it). The engineering right and the owner stay the project's;
  one the IID names otherwise is told by `ied-ownership-taken` (an owner equal to the IED's own is not, a partial right
  is). The report warns `min-requested-scd-not-met` (`instance`, `required: { fileUuid, version, revision }`, `named?`)
  when the IID names the project's file at another version or revision than the IED's own entry does, or not at all
  (that entry follows each configuration edit of the IED), and `process-section-not-placed` for a process part the IID
  holds. The IED's entry for the project's own file (the `MinRequestedSCDFile` whose `fileUuid` is the project's
  `Header` uuid) stays the project's: an update given no base version, from an IID, an ICD or an ISD, or of an IED copy
  a template update carries, never lists it, changes it, adds it nor removes it, whatever the decisions or the
  `decisionPolicy`. It is stamped when the update writes a configuration change. An entry for another file is compared
  as any element. When the IED holds no entry for the project's file and the IID names one, that entry is dropped, with
  no warning. An IID that differs only by that entry brings no change: applied from its report, it is not recorded in
  `IEDSourceFiles`, as an IID that changes nothing. The update writes the IED and the connections it adds. What it adds inside a connection the project
  holds is a change of its own, decided as any update's (see the connections above). An address value the IID gives
  otherwise on a connection the project holds (a `P` of the connection's `Address`, or of a `GSE`'s or an `SMV`'s,
  paired by its `type`) is a group of its own (`modified P`, its `textChange`, `DiffNode.projectValue`): the value is
  the system tool's, suggested `skip`, written only when accepted: an update given no report, or a report and no
  decisions, keeps the project's value, and still records the IID. One the project lacks is offered, suggested
  `accept`; one the IID lacks stays. Under `decisionPolicy: 'every-change'` both wait for a decision. A change of a
  `GSE`'s or an `SMV`'s address lists the IEDs subscribing that control block (`DecisionGroup.subscribedBy`: each IED,
  its inputs naming the block and the block's registrations of it), read once for the report, never by the apply. A
  physical connection (`PhysConn`), `MinTime`, `MaxTime` and the attributes are not compared, and the subnetwork's
  settings stay the project's. A connection the IID puts on another subnetwork is told by `connection-subnetwork-kept`
  (`connection` and `subNetwork`, the project's; `source`, the IID's connection; `sourceSubNetwork`, the name the IID
  gives): the project's subnetwork stays, and nothing of that connection is listed nor written. The warning is for a
  connection held once on each side; an access point the project connects on two subnetworks, the IID on a third, gets
  the subnetwork it adds as a group suggested `accept`, with no warning. Known limits:
  - an IID exported before the project renamed the IED, with or without uuids, is refused `other-name`: rename it back,
    or export the IID again;
  - the connection of an access point the IID adds may be listed nowhere, and is written without a decision;
  - an IID forked onto an open ICD is told the warnings of an IID update (`ied-ownership-taken`,
    `min-requested-scd-not-met`), not those of a fork on an ICD (`version-not-proven`);
  - when the IED names its own owner and the IID names the project's `Header` id, the IID's owner is compared with the
    `Header` id: no `ied-ownership-taken`, although the project keeps the IED's own owner;
  - an ICD update given a `baseQuery` may still list the removal of the IED's `MinRequestedSCDFiles` holding the entry
    for the project's own file, or wait for a decision on it.
- `apply` writes the first placement of the IED of an ISD or an ICD ([`instantiate.ied`](./instantiate#ied)), unless
  its group is skipped, or the update. A report of a first placement applied once its IED is in the project is refused
  rather than placing another: with `REPORT_STALE` (`kind: 'placed'`) for an ICD reported with no scenario, with
  `REPORT_TARGET_MISMATCH` (`meta: { field: 'targetInstance' }`) for one the `template` scenario offered (an ISD
  reported with no scenario, or `scenario: 'template'` given). A report made
  with `scenario: 'instantiate'` given places a new IED each time it is applied.

`doc.query.lifecycle.sourceRoot.ied()` reads the IED a source file holds (see [the root of a template
file](./instantiate#the-root-of-a-template-file)).

#### The base of an IED update

Given a `baseQuery`, `report`, `apply` and `update.ied` check, once per IED, after the device check and before anything
is written, that the base is the version of the device file the IED last records. The check compares the base's `Header` (file uuid,
`version`, `revision`) with the IED's last `SclFileReference` of the update's file type (`IEDSourceFiles`, the last one
listed being the file the IED holds); the file name never decides, the base is the file picked now under any name. In
this order:

1. both name a file uuid and they differ: `template-base-file`;
2. the IED's reference states no version: `template-base-recorded-version-missing`;
3. the base's `Header` states no version: `template-base-version-missing`;
4. the file type, `version` or `revision` differ: `template-base-version`. An absent or empty `revision` is the original
   one and is compared like any value, never refused as missing.

The update is refused with `REVISION_BASE_OTHER_FILE` and nothing is written. `meta` carries `reason`, `recorded` (the
values read from the IED's reference) and `base` (the base's own), each `{ fileType, version, revision, fileName,
fileUuid }`, and `missing: ['version']` for the two missing reasons only. The user action of each reason:

| `meta.reason`                            | What it says                                                  | What to do                                                                                                                                                                |
| ---------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `template-base-version`                  | the base is another version than the one the IED last records | pick the file the IED names (`meta.recorded`), or check the version and update manually                                                                                   |
| `template-base-file`                     | the base and the IED's record name different file uuids       | pick the file the IED was placed from, or update without the previous version (the two-way path), and add the Header uuid in the device tool so later updates can compare |
| `template-base-version-missing`          | the base's `Header` states no version                         | check the version and update manually (without the base, or with a file stating its version)                                                                              |
| `template-base-recorded-version-missing` | the IED's reference states no version                         | check the version and update manually (without the base)                                                                                                                  |

Adding the uuid in the device tool does not unblock the update at hand: the IED keeps the uuid it recorded until an
update records the new file, so the two-way update is the way through.

**Set aside.** An IED that records no device file of the update's type has nothing to compare the base with: the base
is set aside and the update runs without it (two-way, as with no `baseQuery`). Only the report says so: run `report`
first, since `update.ied` given a base the IED records no device file for sets it aside without telling.

**`ReportInstance.templateBase`** (on the IED's instance; absent without a base, and on a placement or any other
instance) says what the update compared with:

```ts
type TemplateBaseComparison =
	| { status: 'compared'; base: SclFileReferenceValues; recorded: SclFileReferenceValues }
	| { status: 'set-aside'; reason: 'no-device-file-reference'; base: SclFileReferenceValues }
```

`base` and `recorded` are `{ fileType, version, revision, fileName, fileUuid }`; the names are reported, never decisive.

The same rule is exported to ask it ahead of a report: `baseVersionVerdict({ recorded, base })` answers
`{ verdict: 'same' }` or `{ verdict: 'refused', reason, missing? }` (`BaseVersionVerdict`, the reasons above), and
`namesBaseVersion({ recorded, base })` whether it is the same.

The check is a guard against a wrong pick, not a proof. Known limits:

- Two files of one device with the same `version` and `revision` and no file uuid of their own (an edition before
  2007 C 5, the B 4 files of a device tool that does not raise the version on an export) cannot be told apart: the
  check lets the second through.
- A file of 2007 C 5 without its own `Header` uuid gets one at import, derived from its bytes. The IED records it as
  the file's own, so another export of that file reads as another file (`template-base-file`): update without the
  previous version, and add the Header uuid in the device tool so later updates can compare. Updating such a file from
  v1 to v2 given v1 as the previous version is refused by the device check (`reason: 'template-base'`): update without
  the previous version.

### Apply result

`apply` returns an `ApplyResult`: the effective `report` plus `instances`, the instance roots the write
produced or reconciled. For an IED copy the report is a new one whose `warnings` are those of the copy as decided (what
the run wrote; none when the IED's group is skipped), the report given left as it was; every other verb returns the
report given. A consumer acts on the roots **in the same transaction** (name, wire, select,
chain) without re-deriving them. Flat arrays are scenario-honest — `instantiate` yields one root set;
`template`/`fork` may reconcile several instances of one template; the not-decided-yet track yields empty arrays.

Each root is an `AppliedInstance`: the element (`ref`) and how the apply wrote it (`placement`, type
`AppliedPlacement`):

- `'placed'` — written for the first time: what an instantiate places (the function, the application and
  the functions it composes, the applications and functions of a substation template), a first placement
  through an update, a function an application gains in an update (placed for that instance);
- `'reconciled'` — an instance the update matched and wrote to: an application, a function it composes,
  a free function of the gained lineage it takes where it stands, a function a fork finds by its own uuid.

An instance is written to when a change of it is accepted, or when the update brings the file reference it
records (its `FunctionSclRef` / `ApplicationSclRef`, see [Provenance after an update](#provenance-after-an-update))
to the newer revision: a template update of an FSD or an ASD the newer revision changes nothing in but its
revision returns the instance. A matched instance the write left as it is is not returned, by `apply` or by a
direct update verb given decisions: every change of it declined, or none brought (an element the project added, kept, is no change), and no file
reference brought to the newer revision — the instance names that revision already (the same revision applied
again), or the update writes no reference on it (a fork; a function or an application updated as part of a
larger template, which keeps the references it holds). Nor is a function an application stands on without this
run placing it or writing to it.

A direct update verb (`tx.lifecycle.update.fsd` / `.asd` / `.ssd`) called **without** decisions is not gated: it
writes everything the template brings and returns every instance it matched, `reconciled`, beside what it placed.
`apply` always passes decisions (the consumer's, or an empty map: each group at its suggested action), so it returns
only what it wrote.

```ts
type ApplyResult = {
	report: DiffReport
	instances: AppliedInstances
}

type AppliedInstances =
	| { verb: 'fsd'; functions: AppliedInstance<'Function' | 'SubFunction'>[] }
	| {
			verb: 'asd'
			applications: AppliedInstance<'Application'>[]
			functions: AppliedInstance<'Function' | 'SubFunction'>[]
	  }
	| {
			verb: 'ssd'
			applications: AppliedInstance<'Application'>[]
			functions: AppliedInstance<'Function' | 'SubFunction'>[]
	  }

type AppliedInstance<Tag> = { ref: Scl.Ref<Tag>; placement: AppliedPlacement }
type AppliedPlacement = 'placed' | 'reconciled'
```

Beyond the roots, `apply` **enriches the returned `report`**: it fills each `DiffNode`'s `appliedRef` —
the element that node became in the applied document — on the tree and on every node of every group, its primary and
its companions (the holders of a copy's group of references included). It completes the source/instance/applied
triple: an `added` node (and added companions) resolves to its freshly-created element, a `matched`/`modified`
node to its own instance element, a `removed` node to nothing, and a reference holder a copy drops (one it does not
write, or removes) to nothing, with what it held. A consumer relates the report to the
result by reading the node (`node.appliedRef`) instead of re-deriving the report→document correlation
structurally — which is how a merge-review decorates a snapshot of the applied document, and why two
instances of one template never collide (each node carries its own `appliedRef`).

The report tells what the **last** apply placed. One report is often applied more than once — a
preview with everything accepted, a dry run with the decisions, the commit — so each apply first
forgets every `appliedRef` an earlier run filled: a node or a mapping the run leaves out carries none. An apply
that writes nothing (decisions still to take) forgets them too, and an apply that fails forgets those it filled
before failing: the transaction is rolled back, and the report points at nothing it wrote.

```ts
type DiffNode = {
	change: 'added' | 'removed' | 'modified' | 'moved' | 'unchanged' | 'target-only'
	sourceRef?: AnyRefOrRecord // template element (added / modified / moved / unchanged)
	instanceRef?: AnyRefOrRecord // existing element (removed / modified / moved / unchanged)
	movedFrom?: AnyRefOrRecord // a moved element's parent now (moved)
	movedTo?: AnyRefOrRecord // the parent it moves under: the instance element, or the source parent when that parent is added (moved)
	appliedRef?: AnyRefOrRecord // what it became after apply (filled by apply; absent on a pure report)
	attributeChanges?: AttributeChange[] // what an accepted update writes (modified)
	typeChanges?: AttributeChange[] // the type references whose type an accepted update brings (modified)
	textChange?: { before: string; after: string } // the text an accepted update writes (modified)
	contentReplaced?: true // a `modified` SCL `Private` holding XML of another namespace whose content differs: compared as a whole, replaced as one change
	// what the update lists but does not apply: the project keeps `before` (a matched node, modified or not)
	keptAttributeChanges?: KeptAttributeChange[] // AttributeChange & { reason: KeptAttributeReason }
	keptTextChange?: KeptTextChange // the text the update keeps: TextChange & { reason: KeptAttributeReason }
	takenOver?: true // a kept value the consumer took over (`resolution.takeOver`), listed as a change
	requiresDecision?: DecisionRequiredReason // why the change waits for a decision of its own
	// ...tagName, children
}
```

### Scenario — instantiate vs template vs fork

The scenarios are **distinct operations**, chosen by the consumer. For an IED, [`scenarioOf`](#which-scenario-applies-scenarioof) tells the scenario from the documents once the consumer says whether it places or updates; for an FSD, an ASD or an SSD dialecte does not infer one from the other (a same-version re-upload is a valid duplicate, so inference is unsafe). `template` and `fork` are the two modes of the **Update** action, distinguished by how the source relates to the target:

- **`instantiate`** — place a **new** instance of the template. Duplicates are allowed: re-applying the same template yields **another** instance (never a silent no-op), with a sibling name collision auto-resolved (e.g. `HMI` → `HMI_1`, and its composed functions `Prot` → `Prot_1`). The placed `name` is an editable field so the user can override the auto-resolved value.
- **`template`** — source is a **template**; reconcile it **onto** its existing instance(s). Elements match by `templateUuid` (= the source `uuid`); added elements are stamped with instance lineage. Names stay the project's: an instance is named where it sits, a template's rename does not reach it. If none exists yet it is the first-time case (instantiate); with existing instances it reconciles in place and never duplicates. _(Was `update`.)_
- **`fork`** — source is a newer **revision of the same file**; reconcile it onto the prior revision, **keeping identity**. Source and target share `uuid`, so elements match by `uuid` (not `templateUuid`); the reconcile updates in place with **no re-stamp and no provenance**, removes an element the previous revision held (`baseQuery`) and the newer one lacks — without `baseQuery` it keeps it, listed as the project's own (`target-only`, kept by default), and `report.revisionBase` is `'absent'`; a reference without a uuid of its own the newer revision lacks is removed either way, as part of the element holding it (an IED's data-flow reference excepted: listed as the project's own, see [decision groups](#decision-groups-full-track)) — and adds a newly added element **keeping its source `uuid`** (so the target converges to the source revision's identity). What a fork places keeps its `uuid` too — a function or an application the newer revision gained, a first fork into a level that lacks it — with no lineage and no `FunctionSclRef` / `ApplicationSclRef` of its own (an SSD fork lists the file in the project's `Header`, as any SSD placement); an element of the project already carrying the `uuid` is the one reconciled, where it sits, never a second copy. A renamed element takes the revision's name (listed as a `name` change), and every path naming it follows; a name a sibling of the project already holds is numbered (`Prot2` → `Prot2_1`), as on a placement, and the report lists the numbered name. The renames of one parent are all written before any is numbered, so two elements trading names keep the revision's. **A fork of the file itself** (the open document is a version of the newer revision's file: both `Header`s name the same file, as an open ISD and its other version do) also re-targets references: a reference of any kind the newer revision points at another element (its uuid attribute changed: an `LNode`'s `lnUuid`, a `SourceRef`'s `sourceLNodeUuid`, ...) is listed as a change of that attribute and written by its uuid alone, the commit's steps writing its names or path from it; when the open document does not hold the new target yet, the change depends on the group adding it, and when the update does not hold it (neither the open document nor what the update brings: an element under a function the update leaves out, such as another IED's specification, is not brought), the reference keeps what it names, no change is listed and the report warns (`reference-retarget-unresolved`: `reference`, `attribute`, `uuid`). A fork into a project keeps the references the project made (an `LNode` stays bound where the project bound it). The single-layer form of an SCD fork — e.g. bringing an FSD/ASD template from revision _n_ to _n+1_.

`report.needsDecisions` gates the track:

- **fast** (`false`) — first-time instantiate or a conflict-free change → `apply` writes headless (pass no `decisions`): it writes what the report lists, each group at its suggested action — an element the project added is kept, a reference the report kept stays. Decisions supplied anyway are honored, user value edits included;
- **full** (`true`) — the instance exists and something changed → `apply` needs `decisions`. Without them it writes **nothing** and returns the report so the caller can drive the review; with them it applies only the accepted groups (across both layers for an ASD).

### A copy inside one document — `scenario: 'copy'`

`verb: 'fsd'` with `ref` a `Function` or a `SubFunction`, or `verb: 'asd'` with `ref` an `Application`, `sourceQuery` the
document's own query and `anchor` the parent the consumer picked: `report` lists the copy as a first placement, `apply` writes it.

- **Identity**: every element of the copy gets a uuid of its own; its `templateUuid` / `originUuid` stay as copied — a
  copy of an instance is another instance of its template, which a `template` update then reaches with the original.
  No provenance is written: the `FunctionSclRef` / `ApplicationSclRef` the original holds is copied as it is.
- **Placement**: the copied root under the anchor (the application in its `Private`). An application is copied with
  **every** function it composes, its `FunctionRef`s naming the copies; a role (`AllocationRole`) or a category it
  shares is reused, given one reference to each copy; a variable or a behaviour applying to what it copies is copied
  with it, named apart. A reference to a level of the topology still names that level.
- **A function lands as the tag the definition admits under the anchor**: a `SubFunction` copied under a level, a Line or a
  Process is placed as a `Function`; a `Function` copied under a `Function` or a `SubFunction` as a `SubFunction` (the two
  tags share one content model; their parents tell them apart). The report lists the root with the tag of the source
  element. A `SubFunction` ref is the root of a copy only: `instantiate`, `template` and `fork` refuse it with
  `OPTION_NOT_AVAILABLE` (`{ option: 'ref', value: 'SubFunction' }`).
- **Categories and roles of a copied function**: a copied `Function` (`verb: 'fsd'`) joins every category classifying
  it and every role (`AllocationRole`) allocating it or one of its subfunctions: each gains one reference per reference
  it holds naming what the copy copies, naming the copy; no category or role is created, none duplicated, and what it
  named before stays as it was (nothing is told left behind). The report lists each as a `kind: 'shared'` row, the
  references it gains with the function's group. A choice creating a role in place of one of them (`{ create }`) is
  refused by `report` and `apply` with `OPTION_NOT_AVAILABLE` (`meta: { option: 'mappings', value: 'create',
  sourceId }`). A copied `Application` (`verb: 'asd'`) joins the roles it refers to
  (`AllocationRoleRef`), not a role that only allocates one of the functions it composes.
- **A shared row is the copy's own where it lands inside**: a category or a role outside what the copy copies, held by
  a level (Substation, VoltageLevel, Bay) that is or holds every parent the copy lands under — the anchor, and each
  function's landing when its level has a row —, is the copy's own: its row is `locked`, on that element, one
  candidate, and a choice made for it is refused (`MAPPING_CHOICE_LOCKED`) by `report` and `apply` alike. Landing
  outside that level, the row is a choice pre-selected on that element (`reason: 'lineage'`), the other elements of the
  tag offered: a choice is followed, the copy joining the element chosen.
- **Where the functions land — one row per source level**: functions sitting on one level of the topology land under
  the anchor, with no row. Sitting on several (an application whose functions are in two bays), the report lists one
  `kind: 'level'` mapping per level they sit on, top-down: a copy's row says where the **content** of that level lands
  ("the functions of `B3` land under `VL2/B1`"), where a template's row says what the level **is** in the project. Each
  lands under the element of the same tag and name directly under where the row above it lands (the anchor for the
  top one) — `reason: 'name'` —, else on that place itself (`reason: 'anchor'`); when that place cannot hold what the
  level holds, the row is the consumer's to choose and `apply` refuses until it is (`MAPPING_UNDECIDED`). The place
  itself is the row's first candidate, the levels of its tag there follow. `resolution.mappings`, keyed by the source
  level's record id, changes a row to another element at or below the anchor (`reason: 'decision'`); a variable or a
  behaviour held by a source level lands where that level lands, and what its variables reach is judged there. A copy
  creates no level and the application has no row: a choice `{ create }` is refused with `OPTION_NOT_AVAILABLE`
  (`{ option: 'decisionMappings', value: 'create' }`), an element the document lacks or one outside the anchor with
  `MAPPING_CHOICE_NOT_A_CANDIDATE`, one that cannot hold a function with `INVALID_PARENT_CHILD`.
- **Names**: a name a sibling holds where the copy lands is numbered (`F1` -> `F1_1`), a typed name taken too, each
  root judged where it lands, apart from what the copy placed there before it. The report gives it on the group of each
  root it places (the Function; the Application and each Function it composes): `keyTaken: { constraint, values,
  takenBy, proposed }` — the values `apply` writes unless the review types others; `takenBy` is the sibling of the
  document holding it, or, with `copyOf: true`, the copy of a source element the copy places there before (named by
  that source element: it has no id before it is written).
- **Outside references** — what the copy carries naming an element of the document outside it is listed per family, one
  `DecisionGroup` each (`kind: 'references'`, id `outside-references:<family>`, depending on nothing), its rows in
  `references: { holder, target, effect }[]`: `source-signal` (a `SourceRef` naming an LNode, effect `cleared`),
  `control-signal` (a `ControlRef` controlling an LNode, `cleared`), `function-reference` (a role's or a category's
  `FunctionRef` / `FunctionCatRef` naming a function the copy does not hold, `deleted`), `terminal-node` (a `Terminal`
  or a `NeutralPoint` on a connectivity node, `deleted`). What each group suggests is its verb's choice
  (`COPY_REFERENCE_DEFAULTS_BY_VERB`): a function (`fsd`) or a Bay (`ssd`) is **dropped** by default for `source-signal` and
  `control-signal` (the data it exchanges with what stays outside is the consumer's to keep), kept for the other two; an
  application (`asd`) keeps every family. Accepted, the reference is written as it is. Skipped, a `SourceRef` /
  `ControlRef` keeps its own content and loses its link — path, uuid and what names the data there removed together —,
  the expected data it lacked filled from what it named (`pLN`, `pDO`, `pDA`, none overwritten); a `FunctionRef` (with
  its `SignalRole`s) or a `Terminal` is not written. A skipped group never leaves its holders' elements out, and a group
  is decided over the roots the copy places only. A reference naming what the copy places follows the copy (one naming
  a function left out names the original), one naming nothing stays as written, and the other references the copy
  carries (a behaviour's variables, a variable's application, a process resource, a terminal on the grounded node) are
  kept as written.
- **LNodes**: no IED travels with the copy, so each copied LNode bound to one is released from it — `iedName` `None`,
  `ldInst` and `lnUuid` removed, its prefix, class and instance as its `LNodeSpecNaming` gives them, the specification
  IED that names removed (its logical device kept), the references of its implementation (a `DOS` / `SDS` / `DAS`
  mapping, a `SourceRef` / `ControlRef` naming an `ExtRef` / `ExtCtrl`) cleared. The report lists each as `unbinds`
  (`CopyUnbind`: the LNode, its `LNodeSpecNaming` and its references, each with the attributes written and removed), the
  original untouched.
- **Refusals up front**: `report.refusals` lists every refusal the commit of the copy would raise (an incoherent uuid
  reference it copies: two exclusive groups held together, data missing beside a uuid, a behaviour variable naming an
  element out of its reach where the copy lands — `REFERENCE_INCOHERENT`, by the source element); the commit refuses
  with the first.
- **Refused** with `OPTION_NOT_AVAILABLE`, before anything is read beyond the copied root: a copy made with a verb
  other than `fsd`, `asd`, `ssd` (a Bay) or `ied` (`meta: { option: 'scenario', value: 'copy' }`); a root other than
  a `Function`, an `Application`, a `Bay` or an `IED` (`{ option: 'ref', value: <its tag> }`); `resolution.sharedFunctions: 'merge'`
  (`{ option: 'sharedFunctions', value: 'merge' }`). An anchor the copy cannot sit under is refused with
  `INVALID_PARENT_CHILD`.

```ts
const target = {
	verb: 'fsd',
	scenario: 'copy',
	sourceQuery: doc.query,
	ref: functionRef,
	anchor: bayRef,
} as const
const report = await doc.query.lifecycle.report(target)
// report.refusals, report.unbinds, and the keyTaken of the function's group, before anything is written
await doc.transaction((tx) => tx.lifecycle.apply({ ...target, report }))
```

### A copy from another document — `scenario: 'copy'`, another `sourceQuery`

The same copy reads another document of the project when `sourceQuery` is that document's query (a file imported a
second time is another document too): `report` and `apply` take it as they take a copy inside one document, with what
follows changed.

- **Identity**: a plain copy, as inside one document — a uuid of its own on every element, `templateUuid` / `originUuid`
  as copied, no provenance written. Linking a project specification to its implementation is the lifecycle verbs' job,
  not a copy's.
- **Outside references** are classified against the document the copy is pasted into, by uuid and kind: kept where they
  resolve, dropped where they would dangle. One naming an element it holds is in its family's group as above
  (`outside-references:<family>`, kept by default). One naming nothing there is dropped, with no choice, in its family's
  shape: an input or an output keeps its content and loses its link, `pDO` (and `pDA` where it named an attribute)
  filled, no `pLN` (nothing there names the class it had); a `Terminal` or a role's `FunctionRef` is not written. The
  report tells each in `warnings` (`code: 'copy-reference-dropped'`, `{ holder, family, effect: 'cleared' | 'deleted'
  }`) and lists no group for them: a decision for one is refused (`DECISION_UNKNOWN`).
- **Categories and roles** are no lock across documents: each is a `kind: 'shared'` row, a choice — onto the element of
  the document with the same uuid (`reason: 'lineage'`), else one of its name where its level lands, else created (a
  category is created where the copy lands; a role is not: the copy joins none there). A choice is followed; a role
  created in place of one is refused as inside one document.
- **Variables and behaviours** applying to what the copy copies are copied with it, a uuid of their own, even where the
  document holds one of the same uuid; what they name outside the copy is left out, as for a placement from a file.
- **LNodes** are released from their IED, and the functions of an application land by one row per source level, as
  inside one document; a level row's candidates and choices are read in the document the copy is pasted into.
- **Nothing left out**: an application copied from another document is copied with every function it composes. A
  decision leaving one out is refused by `report` (when the decisions are given) and `apply` with
  `OPTION_NOT_AVAILABLE` (`{ option: 'leave-out', value: 'Function', sourceId }`): the function would be nowhere in the
  document, and what the copy names of it would name nothing.
- **A role the copy creates keeps only the functions it copies**: an application copied from another document brings a
  role the document holds none of (a role is matched by its uuid, else by its name, else created); that role is written with the `FunctionRef`s
  naming the functions the copy places. A reference naming another function is judged as the other references the copy
  carries out of what it copies: kept when the document holds that function (a group the consumer may skip), else
  dropped and told (`copy-reference-dropped`, `effect: 'deleted'`). A `SubFunction` copied from another document
  creates no role: it joins the roles of the document matched by uuid or name, none otherwise.

### A copy of a Bay — `scenario: 'copy'`, `verb: 'ssd'`

`verb: 'ssd'` with `ref` a `Bay` and `anchor` a `VoltageLevel`, in the document itself or in another document of the
project (`sourceQuery`): `report` lists the Bay as one added group under the anchor, `apply` writes it, in one transaction
(one history step). The copy is its own pass: it places no template, writes no `SclFileReference` and no frame, matches
nothing by `templateUuid`, and the report carries no `templateInstances`.

- **What is copied**: the Bay exactly, with everything it holds — nodes, equipment, terminals and neutral points, logical
  nodes, the functions and applications it holds with their categories and roles, its vendor type —, under the anchor
  (the Bay is the root of the copy, never a row). A Bay linked to it by a terminal is outside the copy (an outside
  reference), never a second Bay to copy. A function the Bay's applications compose outside it is copied too, each where
  the row of its level lands it (the rows are those of `asd`: one per source level, `reason: 'name'` | `'anchor'` |
  `'decision'`, a creation refused with `OPTION_NOT_AVAILABLE`, `{ option: 'decisionMappings', value: 'create' }`); the
  Bay's own level has no row of its own.
- **Names and nodes**: a name taken under the anchor is numbered (`B1` -> `B1_1`, a typed name too, `keyTaken` on the
  Bay's group); the path of each node and what names it (`connectivityNode`, `bayName`, `cNodeName`, `cNodeUuid`) are
  rebuilt for where the copy lands, a terminal on the predefined grounded node naming the grounded node of the copy.
- **Identity**: a uuid of its own on every element, the lineage as copied, no provenance.
- **Categories and roles** of a function the Bay holds: a category or a role held by the Bay is copied with it; one held
  by a level above is, inside one document, the copy's own where it lands inside that level (`locked`), else a choice
  pre-selected on it; from another document a category is created under the copied Bay when the document lacks it. A
  role is created only when an application of the Bay names it (`AllocationRoleRef`): the Bay's applications are placed
  as the `asd` copy places them, with the roles they refer to, and the copied reference names the role the copy created or
  joined. The role rows of the functions no application composes offer no creation (`canCreate: false`), and a creation
  decided for one is refused with `OPTION_NOT_AVAILABLE`, `{ option: 'mappings', value: 'create', sourceId }`: the copied
  function joins the roles allocating the original, it creates none.
- **Outside references**: the families of `asd` / `fsd` above, with the `ssd` defaults. `terminal-node` covers the
  `Terminal` and the `NeutralPoint` naming a node of another Bay; Drop (skip) writes none of them, the equipment stays.
  `source-signal` and `control-signal` are dropped by default.
- **LNodes** are released from their IED (`unbinds`), unless the IED travels with the Bay (`copiedIeds`, below).
- **IEDs** travel when named in `copiedIeds` (`Scl.Ref<'IED'>[]`, absent: none): only an IED the Bay alone uses
  (`full` in `query.lifecycle.boundIeds({ scopeRef: bay })`). The IEDs are copied as one set through the IED copy
  (named first, connections beside the original's without their addresses, `appID` / `smvID` / `ldName` renewed and
  distinct across the set, no subscriber registered): a reference between two of them is kept and follows the copies,
  those leaving the set are two groups (`outside-references:input`, `outside-references:output`) for the whole set. The
  copied LNodes bound to a picked IED are bound to its copy (`iedName`, `sIedName`, `lnUuid`); the report lists one IED
  group per IED; an IED group the consumer skips is left out of the set (its LNodes are released). Name collisions of the
  carried IEDs are not offered here: each takes the next free name. A named IED the Bay shares with another Bay is refused (`reason: 'ied-shared'`), one it does not use
  (`reason: 'ied-not-bound'`), both `{ option: 'copiedIeds', value: <the IED's id> }`.
- **Refused** with `OPTION_NOT_AVAILABLE` (`reason: 'copy-not-offered'`): a root other than a `Bay`
  (`{ option: 'ref', value: <its tag> }`); a source document that is not an SCD or an SSD (`{ option: 'source', value }`);
  a target that is an ICD, IID, CID or ISD (`{ option: 'target', value }`); from another document, a decision leaving
  out a function the Bay's applications compose (`{ option: 'leave-out', value: 'Function', sourceId }`); a named IED not
  fully assigned to the Bay (`ied-shared`, `ied-not-bound`, above). A parent
  other than a `VoltageLevel` is refused with `INVALID_PARENT_CHILD`.

```ts
const target = {
	verb: 'ssd',
	scenario: 'copy',
	sourceQuery: doc.query,
	ref: bayRef,
	anchor: voltageLevelRef,
} as const
const report = await doc.query.lifecycle.report(target)
await doc.transaction((tx) => tx.lifecycle.apply({ ...target, report }))
```

### Which scenario applies — `scenarioOf`

`doc.query.lifecycle.scenarioOf.<verb>(...)` tells the scenario before anything is reported, from the documents
themselves. It only reads, and a refusal is returned as data, never thrown.

**An IED** — `scenarioOf.ied({ sourceQuery, ref, targetInstance? })`: `ref` is the source file's IED (see
`sourceRoot.ied()`), `targetInstance` the IED of the open document the consumer updates; absent, the consumer places
the source IED.

| The consumer      | The source                                                | Scenario      |
| ----------------- | --------------------------------------------------------- | ------------- |
| places the IED    | the IED of an ISD instance file                           | `fork`        |
| places the IED    | any other: a template ISD, an ICD                         | `instantiate` |
| updates on an ISD | another version of its file, or another ISD instance file | `fork`        |
| updates on an ICD | another version of its file (the file is checked)         | `fork`        |
| updates           | an IID (checked to be the IED's own file)                 | `fork`        |
| updates           | any other: the template the IED was placed from           | `template`    |

The answer is `{ scenario, sameFile, correlation? }` — `sameFile` when both `Header`s name the same file (a fork of the
file itself, which re-targets references), `correlation` for an update of an IED of the open document, how that IED
was found (`lineage`, `started-from` or `name`, see [An IED](#an-ied-—-verb-ied)) — or `{ refused: { code, reason, meta, detail } }`: the error `report`, `apply` and
`update.ied` throw for that scenario, with the same key and `meta`, as they read the same checks (a source extension no
IED is read from is the report's to refuse: `apply` and `update.ied` are given the file type). `reason` is one word per
situation. Placing an ISD instance on an open ISD of the same file holding its IED is a fork that updates it, as the
verbs run it. An error thrown by `report`, `apply` and `update.ied` for one of these situations carries the same word as
`meta.reason`, beside the other keys of its `meta`; the `refused` answer holds `reason` beside its `meta`.

| `code`                     | `reason`                                                                                                                                                  |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NOT_A_VERSION_OF_FILE`    | `other-file`, `other-ied` (an ISD, an IID of another IED), `other-device` (an ICD without file identity, an IID of another device), `other-name` (an IID) |
| `OPTION_NOT_AVAILABLE`     | `source-extension`, `source-not-read`, `instance-file-not-fork`, `already-in-project`, `target-holds-one-ied`, `source-not-updated`, `ied-frozen`         |
| `TARGET_INSTANCE_REQUIRED` | `no-instance`, `no-lineage`, `not-an-instance`, `several-instances`                                                                                       |

```ts
const answer = await project.query.lifecycle.scenarioOf.ied({
	sourceQuery,
	ref,
	targetInstance,
})
if ('refused' in answer) return explain(answer.refused) // code, reason, meta
const report = await project.query.lifecycle.report({
	verb: 'ied',
	sourceQuery,
	ref,
	anchor,
	scenario: answer.scenario,
	targetInstance,
})
```

**An FSD, an ASD, an SSD** — `scenarioOf.fsd` / `.asd` / `.ssd({ sourceQuery })` answer `{ sameFile }` only: these
verbs take every scenario, so the consumer states it.

### Decision groups (full track)

`report` is a list of instances (`report.instances`), one {@link ReportInstance} per matched
instance; each instance owns its accept/skip `groups`. `allGroups(report)` flattens the
groups across every instance. The user decides on a **group**, never an individual element — each
group carries its primary change plus the companions that travel with it, so a partial, incoherent
apply is impossible. An element the project added (`target-only`) is never a companion: below a change of the template it
is a group of its own, suggested `skip`, so accepting the change never removes it.

An element the source holds under another parent than the instance does is **moved**: one change, `moved`, whatever the
scenario (an instance's lineage or a fork's uuid pairs it), never added beside itself nor left where it was. Its node
names where it is (`movedFrom`) and where it goes (`movedTo`), and carries its own attribute changes (a rename on top of
the move is the same change); it is a group of its own wherever it lands, suggested `accept`. A move into a parent the
update adds depends on that parent's group (`dependsOn`), and the removal of a parent the moved element still sits in
depends on the move: accepting the removal with the move skipped is refused with `DECISION_DEPENDENCY_SKIPPED`. A move
whose referrers in another IED follow its new path waits for a decision (`changes-another-ied`), those referrers listed
`renamed` in `otherIedImpacts`. Accepted, `apply` writes it with `tx.move` once what the update adds is there and before
what it removes, the record keeping its id; what the moved element itself changes (a rename, its text, what it holds)
is written as for an element paired in place, a move into an added parent included; the commit's steps make what names
it follow. Skipped, nothing is written: the element stays where it was, and so do its attributes. A removal never takes
what the update moves out of the removed element: neither the report (its removal side effects, the references to its
data waiting for a decision) nor the apply reads the moved element as removed. The report's `summary` counts each move
in `moved`.

A function or an application of the process section (the primary a template places in a level) that the source holds in
another level than the instance does is moved the same way: one `moved` change on the primary's own node, `movedFrom` the
level it sits in and `movedTo` the level of the instance the source level stands on (or the source level itself when the
update adds it, the move then depending on that level's group). The level comes from where the instance's frame stands,
never from a name. A level the source gains is never read as another level of the same template: a project level
carrying the lineage of one of them is that level's instance, so a primary moving into a gained level does not make the
gained level stand where the primary still sits; a level the consumer maps it onto, or a project level carrying no
lineage of the template, still can. Accepted, the primary is moved with `tx.move` after what the frame adds and before
what it removes, keeping its record; skipped, it stays where it is. An instance of the template holding the primary
twice is not moved.

An IED's data-flow reference the newer template lacks (`FCDA`, `ClientLN`, `IEDName`, `Association`, `KDC`,
`ServerAt`) is listed the same way, whether the project added it or the template dropped it: nothing tells the two
apart, so it stays unless its removal is accepted. Any other reference without a uuid of its own the template lacks is
the project's own in an update given no earlier version (`target-only`, see
[What an update keeps](#what-an-update-keeps)), and `removed` in the cases listed there.

```ts
type DecisionGroup = {
	id: string // key in the decisions map
	change: 'added' | 'removed' | 'modified' | 'moved' | 'target-only'
	title: string
	primary: DiffNode
	companions: DiffNode[] // read-only detail — travel with the primary, never toggled alone
	dependsOn: string[] // group ids this one requires
	suggestedAction: 'accept' | 'skip' // default when the group is absent from the decision map
	requiresDecision?: DecisionRequiredReason // no default: `apply` refuses decisions that do not name it
	editableAttributes?: EditableAttribute[] // the attributes of `primary` a UI may edit, and how
	sideEffects?: RemovalSideEffect[] // what removing it does elsewhere: types left unused, references, emptied containers (read only)
}

// 'value-outside-enumeration': the project's value of an IED is no longer one its type allows
// 'names-deleted-data': a reference names data the update deletes
// 'unbinds-another-ied': the removal deletes an LNode the project bound to another IED
// 'changes-another-ied': accepting the group changes another IED (report.otherIedImpacts); the subscription bookkeeping
//   the commit does then is listed in report.implementationConflicts.lost, never decided
// 'name-taken': a first placement refusing a taken IED name, whose name another IED holds
// 'name-template': a first placement refusing a taken IED name, named TEMPLATE
// 'removed-but-changed': an IED update given its base removes an element the project changed inside
// 'deleted-but-changed': an IED update given its base adds an element the project deleted and the newer version changed
// 'not-permitted': an IED update given its base, notPermitted 'decide': the project deleted an element only the device may delete
// 'no-default': the report's decision policy (`every-change`) leaves no change a default
type DecisionRequiredReason =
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

type RemovalSideEffect = {
	element: { tagName: string; id: string }
	effect: 'deleted' | 'cleared' | 'conf-rev-not-raised'
}

// derived from the schema, so the report is self-describing and the UI never re-derives them
type EditableAttribute = { attr: string; mode: 'rename' | 'free' }
```

A group that removes elements (a `removed` change, or a `target-only` one whose removal is accepted) lists in `sideEffects` what that removal does outside them, as the delete hooks and the commit then do it: each data type the removal leaves unused (the removed elements were the last to name it) is `deleted`, with the types only it names, first; a control block sending a data set the removal deletes, or one that stays and loses entries, whose `confRev` cannot be raised, is `conf-rev-not-raised` beside its `cleared`; each reference elsewhere in the project naming a removed element — an application's `FunctionRef` to a removed function, a `FunctionCatRef`, an input fed by a removed logical node — is `deleted`, or `cleared` when it keeps its content (`SourceRef`, `ControlRef`, `DOS` / `SDS` / `DAS`, `InputVar` / `OutputVar`, `ProcessEcho`: its uuid, path and companion attributes go); a container the removal or those deletions leave holding nothing goes too (a category without its last reference, the wrapper it leaves empty), `deleted`, with the references to it in turn. Each `LNode` bound to a removed logical node (by its `lnUuid`, or by its names without one) is `cleared`: the commit releases it to its specification, else to no IED. What the group removes itself is not listed. Nothing there is decided: `apply` writes it with the removal. A group is judged on its own, so the list of a report with several groups is not what `apply` writes for all of them: a type two groups each leave one name of is listed by neither and removed by `apply` when both are accepted, and a type a group would remove while another group adds a logical node that reuses it is listed by the first and kept by `apply`. For a report of a single group, the types it lists are the types `apply` removes.

#### Values of an IED the project may set

The value of a data attribute of an IED (a `DAI`'s `Val`) the project may set is the project's: its data attribute is
of kind `Set`, or the IED imports it (`valImport` true), read on the `DAI` when it says so, else on the data
attribute of its type, in the template — a data attribute writing neither is of kind `Set`, not imported, as the
schema has it. A newer template giving another value does not overwrite it: the node lists
it in `keptTextChange` (`{ before, after, reason: 'settable-value' }`), opens no decision and counts in
`report.summary.kept`. Nothing tells a value the project changed from one the template changed: any difference is the
project's. The consumer takes the template's value over with `resolution.takeOver`: for one value
(`[{ element }]`, `element` the project's `Val`), for every value of an IED (`[{ element }]`, `element` the
project's `IED`; another IED's values stay the project's), or for every value of the update (`'all'`). The report then
lists each as a `textChange` (`takenOver: true`), in a group suggested `accept`. A value the project may not set (of any other kind, `Spec`, `Conf` or `RO`, and not imported) takes the
template's, listed as any change. The reconcile takes the take-overs as its `takeOver` input: `apply` passes
`resolution.takeOver` to an IED update, and `tx.lifecycle.update.ied` takes them as its `takeOver`.

#### Control block settings the device lets the system tool configure

An IED's three classes of parts decide who may change them in an update: the system tool's (name, owner, addresses, data
flow, `confRev`, name plate revisions), the device's (data model, fixed settings), and those both may change. A control
block attribute the newer file's `Services` mark `Conf` or `Dyn` (`GSESettings`, `SMVSettings`, `ReportSettings`,
`LogSettings`, per setting, at the IED or at the access point of the block's logical device) is both's: without a base
the project's stays, each difference listed in `keptAttributeChanges` with reason `system-setting`, and the block's
`TrgOps`, `OptFields` and `SmvOpts` children follow the same way when their setting is `Conf` or `Dyn`. A setting left
out is fixed (`Fix`): the newer file's attribute is written as any change, which is every setting of a file without
`Services`. A take-over naming the control block (or its IED, or `'all'`) lists the newer file's value as a change
(`takenOver: true`) and writes it. Given the base the same holds until the three-way comparison of a later lot.

#### Values compared by what they mean

Given the base, a value is compared by what it means, not by how it is written:

- A data attribute instance left out stands for its type's default, and a group-less default stands for every group. An
  instance the project left to its default (deleted, or holding the default) takes the newer version's change without a
  decision, and one the newer version drops to a default equal to what the base held keeps the project's value, listed
  as `project-change` when it differs. Both sides adding the same setting meet as one conflict, never a second instance.
- A value the project holds per setting group where the base and the newer version give one value to every group is
  compared group by group: the newer version's change is written in every group the project left as delivered, a group
  the project changed stays (`project-change`), and a group both changed differently is a conflict.
- An object reference value is equal as written or in the project's names: a reference the base and the newer version
  write in the device's names compares equal to the project's after the project renamed the IED, and the newer
  version's change is written in the project's names.

Only a value the project may set is left to its default; a part the device owns keeps the rule of the not-permitted edits.

A name plate revision (`paramRev`, `valRev` of `NamPlt`) only rises: the newer file's, lower than the project's, is listed
in `keptTextChange` with reason `revision-only-rises` and not written.

A value the project kept different from the newer file's (a setting or configuration value the project may set), while
the update writes other values counted by the same revision (the file's, a take-over, one outside its enumeration, an
added one, one the device fixes), makes a new parameter set, and the update raises the revisions counting it: for each
logical node holding such a value, its `NamPlt` `paramRev` (values of functional constraint `SE`, `SP` or `SG`) or
`valRev` (`CF`) becomes the greater of the project's and the file's, plus 10000. The `LN0` of the logical device stands
for the whole device: it is raised when any logical node of the device keeps such a value and the update writes one the
same revision counts in any logical node of the device. The report lists the raised revision as the change
(`textChange.after`), as the apply writes it. When the update writes none of those values, the project's values stay as
they were, and so does the revision: it is listed in `keptTextChange` with reason `parameters-unchanged`. A revision the
name plate does not state is not created; one that is not a whole number, or that a raise would take past `INT32`, is not raised: the project's value stays
(its node `revisionNotRaised`, `value` the one the raise starts from, the greater of the project's and the file's, while `reference` is the project's `Val`; the file's text listed in `keptTextChange` with reason `revision-not-raised`). A value the consumer took over, written as the file's, is not a kept difference. The constraint of a value
in a structure is its data attribute's.

A fork keeps none of them: the other version's values follow (its names do too), listed as any change, so a
take-over in a fork names no value the project keeps and is refused with `TAKE_OVER_NOT_OFFERED`.

A kept value its enumeration no longer allows (the template's type dropped it from the `EnumType`) cannot stay
silently: its node is `modified` with the template's value as its `textChange`, and `requiresDecision:
'value-outside-enumeration'`. It is a group of its own, never a companion, whose `requiresDecision` says it has no
default: accepted, the template's value is written; skipped, the project's stays. `apply` given decisions that do not
name it refuses with `DECISION_REQUIRED` (`meta: { groupIds }`), before anything is written.

#### Edits of the device's parts: not permitted

An IED update given its base (`baseQuery`) from a device tool's file (ICD, IID) tells what the project edited since the
placement of a part only the device's tool may change, from the Services of the newer file: the project's edit is
**not permitted**. A part is the system tool's to change when its Services say so (a control block whose settings are
all `Conf` or `Dyn`, a data set or entry the device does not fix, a supervision logical node the access point admits, a
data instance holding only values the project may set, a logical node's `prefix` / `inst` unless `ConfLNs` fixes them,
any `desc`); any other part is the device's. A device part the newer version leaves as the base had it, and the project
edited, is:

- an attribute or a text changed: `notPermitted: 'apply'` (default) writes the newer file's value, listed as a change
  with `notPermitted: true` and the value the base held (`base`); `'decide'` keeps the project's, listed in
  `keptAttributeChanges` / `keptTextChange` with reason `not-permitted`, `base` and `undecided: true`, counted in
  `summary.undecided`: `needsDecisions` is true and the instance is not `upToDate`. `resolution.takeOver` writes the
  newer file's (a change, `takenOver`), `resolution.keep` keeps the project's (no longer undecided). `apply` and
  `update.ied` refuse an undecided edit with `DECISION_REQUIRED` (`meta: { elementIds }`), before anything is written;
- an element deleted: put back as the newer file has it (`added`, `notPermitted: true`); under `'decide'` its group
  waits (`requiresDecision: 'not-permitted'`): accepted, it is added, skipped, it stays deleted.

A part the system tool may change, an element the project added, a project equal to the newer version, and any
update given no base are as before.

#### Data set entries and supervision the device lets the system tool change

A data set is **fixed** when the newer file fixes its structure: a control block of its logical node naming it whose
settings do not let the system tool configure `datSet` (`Conf` or `Dyn`; a settings element left out is `Fix`), a
`ConfDataSet` (at the access point, else the IED) with `modify="false"`, or more entries than its `maxAttributes`. A data
set no control block names follows `ConfDataSet` alone (absent: existing data sets may be modified). A file with no
`Services` states the defaults at every level: a data set a control block names is fixed. An entry of the project's own that the newer file drops (and the version the IED was placed from
never held, or no version is given) is, in a fixed data set, removed as the file's entries are the data set: its node is
`removed` with `reason: 'data-set-fixed'`, and the report warns once per data set (`report.warnings`, code
`data-set-entries-removed`, `dataSet`, `reason`). In any other data set it stays the project's: `target-only` with `reason:
'data-set-modifiable'`, its group suggested `skip`; accepted, it is removed. Keeping the entries would take the data
set past `maxAttributes` (the newer file's entries and the project's kept ones, given a version too): they are `removed`
with `reason: 'data-set-over-max'` and the same warning (its `reason` tells the two apart). The removal of an entry of a fixed data set, or of one past `maxAttributes`, is written whatever the decisions: the
device states that structure. Its node carries `forced: true` and its group is a group of its own with `forced: true` (`DiffNode.forced`,
`DecisionGroup.forced`): suggested `accept`, never waiting for a decision (under the `every-change` policy too), and an explicit `skip` for it is
refused with `DECISION_FORCED` (`SCL2022`), nothing written. Given the version the IED was placed from, an entry that version held and the
newer file drops is `removed`, as any element the newer file dropped; an entry the project added after it stays the
project's (`target-only`). An entry the newer file adds is written. `DataSet` elements the project made (no lineage) are
untouched.

The `confRev` of a control block naming a data set whose entries change follows what is written. When the project's own
entries stay beside the file's (whether or not the update changes anything else in the data set), the written data set is no copy of the file's: each block takes the greater of the
project's and the file's `confRev`, plus 10000 (the block's change in the file does not replace it); applying the same
file again, the structure the project holds does not change, so a block whose `confRev` already stands above the file's keeps it. Otherwise a block
the file raises above the project's takes the file's value, and any other is raised by 10000, as before.

`Resolution.supervision` (`'follow-source'`, the default, or `'keep-project'`) says what an update given no version the
IED was placed from does with the project's supervision logical nodes (`LGOS`, `LSVS`). `'keep-project'` keeps each one
the newer file dropped (`target-only` with `reason: 'supervision'`, its group suggested `skip`; accepted, it goes), and the
value of a supervision logical node the file holds stays the project's (`keptTextChange` with reason `supervision`; only the `setSrcRef` of the `GoCBRef` or `SvCBRef` data object counts as a subscription reference, and a kept `setSrcRef` beside a written setting raises `paramRev` like any kept setting; taken
over with `resolution.takeOver`). Given a version the option is ignored: the three-way comparison decides.

#### Supervision logical nodes the device lets the system tool hold

The newer file's `SupSubscription` gives each category of supervision logical nodes a maximum for the whole IED: `maxGo`
for `LGOS`, `maxSv` for `LSVS`. It is read from the `Services` of the file's IED; when the IED declares none, from the
`Services` of the file's access points, the lowest maximum when several declare one (an access point is looked up by its
name in the file). Absent or 0, only the file's own logical nodes exist: an `LGOS` or `LSVS` the project made (no
lineage) is `removed` with `reason: 'supervision-not-admitted'`. Above 0 the written ones of a category are counted over
the IED, in this order: the file's, those the project keeps that the file dropped (`Resolution.supervision:
'keep-project'`, or the last one when the file drops them all), then the project's own in document order. A kept one
past the maximum is `removed` with `reason: 'supervision-over-max'`, as is an own one the maximum leaves no room for. An
own one is kept only when it is admitted: its logical device is still in the file, and a logical node of its class
that stays in that device (the file's, or one the project keeps) references the same type (the same content, read as
the update reads a type change: a type an import renamed is still the same type, another type under the same id is
not). A number the file's logical node holds is no refusal: the own one is renumbered as ever. Both removals are forced
(`forced: true`): written whatever the decisions, an explicit `skip` refused with `DECISION_FORCED`. The file's own
logical nodes are always written, even above the maximum; the report then warns `supervision-over-max` (`instance`,
`lnClass`, `maximum`, `written`), once per category of the IED. When the maximum is above 0 and the file drops the last
logical node of the category without the consumer keeping the project's, the project's first dropped one that carries a
lineage stays (`target-only`, `reason: 'supervision'`) and the report warns `supervision-last-removed` (`instance`,
`lnClass`, `logicalNode`). The findings are listed on the IED's node (`DiffNode.supervisionFindings`). A file with no
capabilities (a fork) and a tree that is no IED are not gated. Given the version the IED was placed from, the three-way
comparison decides what the file dropped; the admission and the maximum read what is written.

#### References to data an IED update deletes

A newer template may delete data the project still refers to: a logical node, a logical device or a control block it
no longer holds, or a data object or attribute the new type of a logical node lacks (an entry names its data under a
functional constraint, `fc`: a data attribute moved to another one is deleted for it). Each reference of the project to
such data — a data set entry (`FCDA`) and an input (`ExtRef`), in this IED or another, outside what the update removes
itself — waits for a decision of its own (`requiresDecision: 'names-deleted-data'`), and the group deleting the data
depends on each (`dependsOn`): `apply` refuses decisions that do not name one (`DECISION_REQUIRED`), and refuses to
delete the data while one is skipped (`DECISION_DEPENDENCY_SKIPPED`). An entry the project added to the instance's data
set is its node in the tree, a group of its own even inside an element the project added (an input it keeps listed
`modified`, its source attributes going); any other reference is a group of its own beside the tree: an entry listed
`removed`, an input `modified`, its source attributes listed going (`removed` when it holds no internal address and its
whole source goes). The report's `summary` counts these too.

Accepted, an entry is removed and every control block of its logical node sending its data set takes its next
configuration revision; an input keeps its internal address (`intAddr`), description, service and expected data
(`pXxx`) and loses its source: all of it for deleted data (an input left for a later binding), the attributes naming the
control block only (`srcLDInst`, `srcPrefix`, `srcLNClass`, `srcLNInst`, `srcCBName`, `srcCBUuid`) for a deleted control
block; an input with no internal address losing its whole source is removed. These are the delete cascade's writes (see
[references](./reference)), applied with the decision. Skipped, it stays, and so must the data. References are found by
the uuid naming their target (`lnUuid`, `srcCBUuid`): the commit gives every reference whose names name one element its
uuid, so a reference by names only is one naming nothing. A control block sending a data set the update changes rises
once, whatever removed its entries. A reference accepted while the deletion it waits for is skipped is written all the
same (its source cleared, or it goes): the decision on it is the consumer's. Removing an element the project added takes the references in it: its group depends on the decision of each one
waiting there.

The attributes classified are those the element's definition declares where it sits — the type it names with `xsi:type` included — not only the tag's. Each is `identity`, `reference`, `rename` or `free` (`AttributeEditability`); only the last two are listed. Schema-derived classification also decides what is **not** editable: reference attributes (paths/uuids, the uuids and names of a tuple reference — an `ExtRef`'s `iedName`/`ldInst`/`lnClass`/…/`lnUuid`/`srcCBUuid`, an `FCDA`'s `lnUuid`, a `ConnectedAP`'s `apUuid`, an `LNode`'s binding `iedName`/`ldInst`/`prefix`/`lnClass`/`lnInst`/`lnUuid` — and type-id refs such as `lnType` and `DO`/`SDO`/`DA`/`BDA` `type`) are `reference` — system-owned, resolved internally, never surfaced as editable. The same reference attributes are left out of the comparison of a matched element, and never written on it: an instance's uuids name its own elements, the template's name the template's (an instance whose IED was renamed reads as unchanged, its `FCDA` and `ExtRef` naming its own logical node). A tuple reference's names are left out when either side writes the uuid they follow (the rename is the IED's, listed once); names neither side writes a uuid beside are the reference itself, compared as any attribute. On top of that, a **locked `LNode`** (bound to an IED — `iedName` set, not `'None'`) owns where it is implemented (`iedName`/`ldInst`/`prefix`/`lnClass`/`lnInst`, and `lnUuid`, the logical node it is bound to): `reconcile` never writes them, even when a UI-instructed edit lists them, and none of them is a change to decide. Its type is not implementation: the type of an `LNode` is what it was specified with, its implementation does not change it, so a template changing the type of a bound `LNode` changes it as for any other — listed in `typeChanges`, decided with its group (see the type below). A consumer keeping the type of bound `LNode`s asks the report for it (`resolution.boundLogicalNodeTypes: 'keep'`): the change is then listed on the node's `keptAttributeChanges` as `{ name: 'lnType', before, after, reason: 'bound-logical-node' }` and not applied. A kept change opens no decision: an instance whose only difference it is stays `upToDate`, and `report.summary.kept` counts it. Its implementation differs from the template by design and is never listed. What the template specifies for it is compared with its `LNodeSpecNaming` and written there: a template now specifying `XCBR3` changes `sLnInst`, the `LNode` stays bound where it is. A `fork` keeps the binding made in the project too, even when the newer revision binds the `LNode` elsewhere. The binding is the lock (`dataModel.isLNodeLocked`); a binding to a logical node the document does not hold is released by `apply` for what it places (see [below](#lnodes-placed-bound-to-a-device-the-project-lacks)) and by the extract clean-up.

**A logical node's type is compared by what it holds.** `lnType` names a type of the element's own document: a template and a project may hold the same type under two ids (the project reused an equal type it held when the template was placed), or two types under one id (two library files written apart). So it is never compared or written as a value: the type each side names is read in its own document and compared by its content (`signature.elementSignature`, ids left out, the types it names folded in). An equal type under another id is no change; a type the template changed under the same id (a data object gained, a data attribute changed, an enumeration value) is one, listed on the element's node as `typeChanges: [{ name: 'lnType', before, after }]` — `before` the id the instance names, `after` the id the template names, which may be equal — and decided with the element's group like an attribute change. Accepted, `apply` brings the template's type through its closure (`dataModel.importTypes` with the element as a follower): an equal type the project holds is reused, a free id kept, a taken one forked, and the element is pointed at the id that resolves to — never at the template's id as it is. The type the element leaves is removed once nothing else names it, and a fork then takes the freed id back: a type only this template's instances name is updated in place, under its id; one anything else names — an instance of another template, an element of the project, a logical node of an IED, an instance whose group is skipped — is left as it is, and the instance moves to a fork. Several instances updated in one apply end on one type. A template naming no type any more clears the element's; a template naming a type its own file lacks brings nothing. `apply` writes the type changes the report lists in the groups it accepts; the update verb called on its own (no report) writes every one.

An instance of a template also keeps what it configures where it sits — a `BehaviorDescription`'s `fileReference` (the file describing the instance's behaviour) and a `Variable`'s `value` (set for the instance, or by the variant it selected): a template update never writes them, and a template changing one is listed on the node's `keptAttributeChanges` with `reason: 'instance-configuration'` — no decision, the instance stays `upToDate`. A `fork` writes them, as it writes the revision's names; an element the update adds carries the template's. So does an input or output of an IED (`ExtRef`, `ExtCtrl`) the project bound to a source: the attributes naming that source (the data and the control block sending it, their uuids) are listed as kept with `reason: 'data-flow'`; its internal address, description, service and expected data (`pXxx`) follow the template. One the project holds unbound takes the template's.

`apply` takes `resolution.decisions: Map<groupId, GroupDecision>` where a decision is either a plain
accept/skip or an object carrying **edited values** for the group's `editableAttributes`:

```ts
type GroupDecision =
	| 'accept'
	| 'skip'
	| { action: 'accept' | 'skip'; values?: Record<string, string> }
```

A group absent from the map defaults to its `suggestedAction` — `accept` for most changes (so an
empty map applies everything), but `skip` for a `target-only` group, so an author-added element is
kept unless the user explicitly opts into removing it. The engine rejects a set that accepts a group
whose `dependsOn` parent is skipped, and, before anything is written, a decision for a group the report does not
list (`DECISION_UNKNOWN`: decisions taken on another report) and a report whose group depends on a group it does not
list (`DECISION_DEPENDENCY_UNKNOWN`).

**An addition that cannot be written is listed.** An element the template adds that collides with one the instance
holds where it lands, on a key none of whose fields can be changed (an `LNode` sharing class, instance, prefix,
device and IED with an `LNode` the project added), carries it on its node:

```ts
type IdentityCollision = {
	constraint: string
	fields: string[]
	collidesWith: { tagName: string; id: string }
}
// DiffNode.identityCollision?: IdentityCollision
```

The report then needs decisions (`needsDecisions: true`): its group can be skipped, or accepted together with the
removal of `collidesWith` (the project's own element, a `target-only` group suggested `skip`). Accepting it while
`collidesWith` stays is refused by `apply` with `IDENTITY_COLLISION` before anything is written (see
[Placement collision resolution](#placement-collision-resolution)).

What a placement writes, the report says goes with it (`dependsOn`), on a first placement and for
what an update places afresh:

- **a level takes what it holds with it** — a group placing an element inside an element another
  group adds (a function in a bay the placement creates) depends on that group;
- **a reference goes with what it points at** — a group adding a reference to an element another
  group places (an application referring to the functions it composes) depends on that group.

Every leave-out is honoured: leave out a bay with what it holds and nothing of it is written — not
even the provenance when nothing at all is left; leave out a function and the bay is placed without
it; leave out an application and the functions it composes are placed without it. Leaving out a level
or a function while keeping what depends on it is refused before anything is written. A consumer that
leaves out a group leaves out what depends on it in the same move — the decisions it passes to
`apply` are then the ones the preview shows.

#### What an IED update leaves short of the specification

An IED update keeps every binding of the project (a locked `LNode` stays where it is implemented), so a newer file
changing the class or the type of a bound logical node may leave an `LNode` implemented by a logical node that no longer
gives what the `LNode` specifies. The report lists each such `LNode` once its groups are accepted, as information: no
group waits for it, nothing is decided on it, the binding is kept. Beside them it lists the system engineering of the
project the update loses ([What an IED update loses](#what-an-ied-update-loses)). The field is present when either list
holds something, both lists then present.

```ts
// DiffReport.implementationConflicts?: { specifications: SpecificationConflict[]; lost: LostEngineering[] }
type SpecificationConflict = {
	lnode: Scl.Ref<'LNode'>
	logicalNode?: Scl.Ref<'LN' | 'LN0'> // the bound logical node; absent for an LNode on no IED
	ied?: string // its IED's name
	mismatches: SpecificationMismatch[]
	groupIds?: string[] // the groups bringing it, in report order
}
type SpecificationMismatch =
	| { kind: 'ln-class'; specified: string; implemented: string }
	| {
			kind: 'data-missing'
			data: Scl.Ref<'DOS' | 'SDS' | 'DAS'>
			logicalNode: Scl.Ref<'LN' | 'LN0'>
			dataPath: string[]
	  }
	| {
			kind: 'type-data-missing'
			lnType: string
			specifiedOn?: Scl.Ref<'LN' | 'LN0'>
			dataPath: string[]
	  }
```

Which `LNode`s are checked:

- **one bound to a logical node of a real device's IED** (`classifyIeds`: `implemented`) is checked whole;
- **one on no IED** is checked for the data a mapping names in a logical node of a real device's IED, and for nothing
  else: a record's own mapping (`mappedLnUuid`), or the one of the `DOS` or `SDS` above it, a `DAS` with no mapping of
  its own being named under the data its `DOS` maps (such an `LNode` has no logical node of its own to name it in);
- **one bound to a logical node of a specification IED** is the specification itself and is not checked; neither is one
  naming a logical node the document lacks.

What is checked, in this order:

- **`ln-class`** — the class the `LNode` specifies is the one its specified naming keeps (`LNodeSpecNaming@sLnClass`),
  never its binding attributes; with no specified class nothing is compared. It is compared with the bound logical
  node's `lnClass`.
- **`data-missing`** — each `DOS` / `SDS` / `DAS` of the `LNode` is resolved to the logical node and the data path its
  mapping names, and the path is looked up in that logical node's type. A missing path is listed once, at the topmost
  record failing: a `DAS` below a `DOS` already listed is not, unless the `DAS` is mapped on its own (its own mapping
  is then checked). Data mapped into a logical node of a specification IED is not checked, whatever the `LNode`: such
  a logical node implements nothing. An array index (`ix`) is ignored.
- **`type-data-missing`** — the type the `LNode` specifies is its own `lnType` when the document holds it, else the type
  of the logical node of the specification IED its specified naming names (`sIedName`, `sLdInst`, `sPrefix`,
  `sLnClass`, `sLnInst`; `specifiedOn` names that logical node). Each data object of that type, and each sub data object
  below one the bound type holds, is looked up by name in the bound logical node's type.

The report lists only what the update brings: the check runs on the project as it stands and on the project as the
update would leave it (a retyped logical node read in the newer file's types, a reclassed one with its new class), and
a mismatch present before is the project's, not listed. A record below one failing before is not looked at before,
so when the update gives the data above it, a mismatch below is listed though the project lacked it too: the conflict
is real once the update is applied. Each mismatch brings the group of the logical node it reads:
the bound one for a class or a type, the one the data resolves to for data. For a report retyping or reclassing no logical
node the specification check reads nothing more; otherwise it makes a fixed number of reads, whatever the number of
`LNode`s (what the update loses has its own reads, below). A group skipped leaves its
logical node as it is, so the conflict it brings does not come. An `LNode` the update newly binds (it names a logical
node the project lacks and the update adds) is not in the report, as only logical nodes the project holds are compared;
once the update is applied, the query lists it if its implementation falls short.

The project as it stands is read by `query.lifecycle.implementationConflicts`: every conflict of the document, without
groups. Given an IED, only the `LNode`s it implements, wholly or by their data; an IED the document does not hold lists
nothing.

```ts
const { specifications } = await doc.query.lifecycle.implementationConflicts({
	iedRef: { tagName: 'IED', id: iedId },
})
```

##### What an IED update loses

The system engineering the project made around the IED that the update takes away, once its groups are accepted, in
`implementationConflicts.lost`: listed, never decided. Each entry restates what the report already decides (a removal,
a group waiting for `names-deleted-data`, a forced removal, an other-IED impact) and names the groups making it hold,
`groupIds`, in report order: it holds once every one is accepted.

```ts
type LostEngineering =
	// a bound input of the IED the newer file drops (itself, or an element holding it): its binding goes
	| {
			kind: 'input-dropped'
			input: Scl.Ref<'ExtRef'>
			groupIds: string[]
			registrations: RegistrationEnd[]
			supervisions: SupervisionEnd[]
	  }
	// an input of another IED whose subscription to the updated IED ends: its other-IED impacts, restated
	| {
			kind: 'subscription-lost'
			input: Scl.Ref<'ExtRef'>
			ied: string
			effect: 'cleared' | 'deleted'
			groupIds: string[]
			registrations: RegistrationEnd[]
			supervisions: SupervisionEnd[]
	  }
	// a data set entry of the IED the project holds that the update removes, with the report's reason
	| {
			kind: 'entry-removed'
			entry: Scl.Ref<'FCDA'>
			dataSet: Scl.Ref<'DataSet'>
			reason: 'names-deleted-data' | 'data-set-fixed' | 'data-set-over-max'
			groupIds: string[]
	  }
	// a supervision logical node the project made that the device's SupSubscription refuses
	| {
			kind: 'supervision-removed'
			logicalNode: Scl.Ref<'LN'>
			reason: SupervisionRefusal // 'supervision-not-admitted' | 'supervision-over-max'
			supervised?: string // the control block reference its setSrcRef holds
			groupIds: string[]
	  }
type RegistrationEnd =
	| { element: Scl.Ref<'IEDName' | 'ClientLN'>; ied: string; effect: 'deleted' | 'cleared' }
	| { element: Scl.Ref<'IEDName' | 'ClientLN'>; ied: string; leftAsIs: KeptRegistrationReason }
type SupervisionEnd = { logicalNode: Scl.Ref<'LN'>; value: Scl.Ref<'Val'> }
```

The entries come by kind in this order, each kind in document order. An unbound input the newer file drops is the
device's alone and is not listed.

**The bookkeeping, shown before the commit does it.** Once no input of a subscriber IED names a control block any more,
the commit deletes the subscriber's registrations on that block (an `IEDName` or a `ClientLN` naming it) and clears
the `setSrcRef` value of its logical node supervising the block. While some of its inputs still use the block, a
registration naming only the part of the IED whose inputs end (its access point, logical device or logical node) is
deleted, or cleared to the IED (`effect: 'cleared'`, its device part attributes removed) when a remaining input of the
IED is named by no registration: one at most is cleared so. The report shows it beside each input that ends: the
commit's own planner is run once over every input and control block the update ends, and each registration and value
it plans is listed with the inputs of its control block and subscriber IED (`ied` names the IED holding the block).
Two inputs of one subscriber on one block carry the same registrations and values, and each names the groups of both:
the bookkeeping comes only once both go. The groups are merged per control block and subscriber IED even when the plan
lists nothing for that pair: `groupIds` is a sufficient condition (once every group listed is accepted the entry
holds), not a minimal one, so an entry may name groups that each hold it on their own. A registration the commit keeps is listed with `leftAsIs`, the reason
the commit gives (`'eng-right-fix'`: the publisher holds the `fix` engineering right; `'buffered-preconfigured'`,
`'indexed-position'`: a client whose position counts); `leftAsIs` is the listing's word for what the commit keeps. A
control block the update removes takes its registrations with it: none is listed for it.

As the commit does, the bookkeeping leaves alone an element the update itself writes or removes, element by element: a
registration or a value the apply removes (with an element holding it), or whose own content it writes (a read-only
`setSrcRef` value the newer file gives), is not listed. A value the project keeps over the newer file's (a settable
one) is not written by the update, so the commit clears it and it is listed; a write elsewhere in the supervising
logical node (a behaviour value the newer file adds) leaves its value listed. Under `supervision: 'keep-project'` the
listing follows the commit through the same rule. The parameter revisions the commit raises on a cleared supervision
are not listed.

A report ending no input or control block and refusing no supervision reads nothing more; otherwise a fixed number of
reads, whatever the number of inputs.

Known limits:

- In a publisher received with the `dataflow` engineering right, the commit's last step takes back the deletion of a
  registration naming another IED than the project's own, so that registration stays; the listing still says
  `effect: 'deleted'` there, and `leftAsIs` carries only the planner's own reasons.
- A registration is matched to its subscriber by the IED name it holds (an `IEDName`'s text, a `ClientLN`'s
  `iedName`): one whose name is stale but whose uuid names the subscriber is planned by the commit but not listed.
- `lost` restates what the report decides: a report group that should not be there (a removal the update does not
  really make) is restated as it stands.
- The update's own writes the listing leaves alone are the report's groups and their side effects; the reference
  values the commit rewrites when an access point, a logical device or an IED is renamed are not among them. Since that
  rule reads every group, declining a group may change what is listed under another.
- An input or a control block of the updated IED that the update clears, or deletes as a side effect, rather than
  drops (an input subscribed to its own data or block that the update removes) is not listed with its bookkeeping.

Types `ImplementationConflicts`, `SpecificationConflict`, `SpecificationMismatch`, `LostEngineering`,
`RegistrationEnd`, `SupervisionEnd`, `SupervisionRefusal`, `ImplementationConflictsParams` and `ProjectImplementationConflicts` are exported.

#### Who owns a change of an IED update

Each changed node of an IED update's report, and each of its groups, says which tool owns the change: `ownership`, `{ owners, iedToolMayNot? }`. `owners` is `'ied-tool'` (the IED's data model and its values, its internal addresses), `'system-tool'` (the communication section and its addresses, the data flow: the binding of an input to its source, the clients a control block allocates, the process specification) or both: a node changing both an input's binding and its internal address, and a group holding nodes of each, carry both. It is information only: no group is marked, suggested or made to wait for a decision by it. A group that changes no node of its own carries no `ownership`.

For an update from the file of an IED's own tool (an ICD or an IID), `iedToolMayNot` lists what that tool may not change in an IED the project configured, in this order:

| Flag                  | The change                                                                                                                                                         |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `data-flow`           | an input's binding to its source, an input added or removed that holds no internal address, a client allocated to a control block                                  |
| `communication`       | an address or a connection of the communication section                                                                                                            |
| `name`                | the name of an element changes: an IED, a logical device, a logical node, a control block                                                                          |
| `referenced-data`     | a removal of data another IED subscribes to, or an `LNode` of the substation section is bound to                                                                   |
| `used-by-another-ied` | a data set with an entry another IED subscribes to (or sent by a control block another IED is a client of), or a control block another IED is a client of, changes |

An update from any other file (a specification) says `owners` only: those limits are not the file's. The owner of a data set, a control block, an input or a removal is read from the project, not from its tag: a data set that no other IED subscribes to or registers is read as the IED tool's (the document allows that reading; the file cannot show which data sets the IED tool created, which would limit it further), one that another IED subscribes to or registers is the system tool's. An element of the process side (an `LNode` the file specifies) is the system tool's.

### Shared-element mappings

Some elements are held once by the project and shared — an `AllocationRole` several applications refer to, a `FunctionCategory` classifying several functions. A template that brings such an element does not necessarily copy it: it **maps** it onto an element of the project, or creates a new one. `report` lists that decision for every shared element the template brings, and the consumer may change it.

```ts
type ReportMapping = {
	id: string // the key of a choice made for it: the record id of the SOURCE element, or `<placedFor id>::<source id>`
	sourceId?: string // record id of the source element, when `id` is scoped to `placedFor`
	placedFor?: AnyRefOrRecord // the project element this mapping is decided for, when listed once per such element
	tagName: string
	kind: MappingKind // 'level' | 'shared' | 'match': a structural level of the template, a shared element, or an element the project made that the template now adds
	mapping?: DecisionMapping // where it lands, as resolved — absent: the consumer has to choose
	projectOwned?: true // it lands on an element the project owns (reused, not an instance of the source element)
	parentPath?: string // for an element to create: the path of the element it is created under
	reason: MappingReason // 'decision' | 'lineage' | 'name' | 'anchor' | 'only' | 'none'
	ambiguous: boolean // something qualified and nothing was picked
	locked: boolean // the instance being updated already carries this mapping, or a copy landing inside the level holding the element reuses it: shown, not changeable
	canCreate: boolean // `{ create }` may be decided for it: false when locked, and for rows a copy creates none of
	candidates: MappingCandidate[]
	dependsOn?: string // the mapping this one follows from (the level above)
	appliedRef?: AnyRefOrRecord // filled by `apply`: the element it became, or was mapped onto
}

type MappingCandidate = {
	ref: Scl.Ref<Scl.ElementsOf>
	title: string
	path: string
}

type DecisionMapping = { existing: Scl.Ref<Scl.ElementsOf> } | { create: { name?: string } }
type DecisionMappings = ReadonlyMap<string, DecisionMapping> // keyed by `ReportMapping.id`
```

`ReportMapping`, `MappingKind`, `MappingReason`, `MappingCandidate`, `DecisionMapping` and `DecisionMappings` are exported from `@dialecte/scl/v2019C1`.

`canCreate` tells a consumer whether to offer "create" for a row. It is `false` for:

- a **locked** row, on a placement, an update or a copy: the element is the instance's own or the copy's own, and
  `mapping` says where it lands (on an update, `{ existing }`). A `{ create }` choice for it is refused by `report` and
  `apply`;
- a **role** row of a function copy: a copied function joins the roles allocating the original and creates none. The
  row can still read `mapping: { create }`, as the report resolved it when the project holds no such role: nothing is
  created and the function joins none;
- a **level** row of an application copy over several levels: a copy creates no level.

Every other row has `canCreate: true`. An application move (see [Move](./move)) lists no mapping, so its report carries
no `canCreate`; a level to create given to a move is refused with `OPTION_NOT_AVAILABLE` by the same level check a copy
uses.

- **Resolved by default**, first answer wins: the one project element created from this source element by an earlier placement, whatever it is named now (`reason: 'lineage'`); else the project element of the same name when there is exactly one (`'name'`); else a new element (`'none'`). Where several elements qualify equally, none is picked (`ambiguous: true`): the mapping is left **undecided** — `mapping` is absent, the report sets `needsDecisions`, and `apply` refuses (`MAPPING_UNDECIDED`, before anything is written) until the consumer passed a choice, an existing element or `{ create: {} }` — for a level, a choice for a level above it it follows from is enough; a mapping decided for one instance (`placedFor`) whose every change is skipped is not asked for.
- **`candidates`**: every project element of that tag, listed from the placement outwards — the anchor's own level, each level above it, then the rest of the project. For an SSD, the anchor is where its unit lands (the deepest level of the project it sits on), not the element the consumer started from. For a `locked` mapping, the one element it is mapped onto.
- **A new element** carries the name asked for: the one the consumer chose, else the source name. The report does not predict the name written: `apply` makes it free where the element lands ([placement collision resolution](#placement-collision-resolution)), and the consumer's own step may change it again. What was written is read at the element the mapping leads to once applied (`appliedRef`, on the report `apply` returns — in a preview, on the prepared document). `parentPath` tells where the element is created, as asked for.

To change a mapping, pass the choice and ask for the report again; then apply with the same `resolution`:

```ts
const decisionMappings = new Map([[roleMapping.id, { existing: roleMapping.candidates[0].ref }]])
const report = await doc.query.lifecycle.report({
	...target,
	resolution: { mappings: decisionMappings },
})
// report.mappings and the review tree now show the role matched onto that element
await doc.prepare((tx) =>
	tx.lifecycle.apply({
		...target,
		report,
		resolution: { decisions, mappings: decisionMappings },
	}),
)
```

A `Variable` or a `BehaviorDescription` is not shared: it belongs to the instance it configures. Each placement clones its own at the template's level — never mapped onto, never merged into, an element of its name the project holds — and numbered when its name is taken there (`VXCBR_1`), as any placed element. It is not listed in `report.mappings`: where it lands is not the consumer's to choose. An update reads each instance's own one: the one created from the template's for that instance, else the one an earlier placement gave the instance's references to — never one of another instance. A document where an earlier version made one variable for several instances is read as it is: each instance compares its own references with the template's, nothing else is listed, nothing is split.

A choice the report cannot honour is refused, by `report` and by `apply`: a source element the report does not list (a variable or a behaviour description among them), a project element that is not among the candidates, or a mapping that is `locked`.

The element a source element is mapped onto stays the project's: its own attributes are neither compared nor written, it receives no `templateUuid`, and only what the source contributes below it (an `AllocationRole`'s function references, a `FunctionCategory`'s classifications) is added. The references to it follow (`AllocationRoleRef`, `FunctionCategoryRef`: uuid and path).

Inside such an element, a named container the source brings (a `SubCategory`) lands on the container the project element already has: the one created from it by an earlier placement, else the one of the same name — which is the project's too, so its attributes are left alone. A container with no counterpart is added. What the project element holds besides is neither announced nor touched.

Mappings are resolved for every verb — a function's categories (`verb: 'fsd'`, and the functions an application composes or an SSD carries), an application's roles (`verb: 'asd'`, or carried by an SSD) — on a first placement and on every update.

#### On an update

An update finds, for each instance, the project element that instance already holds for a shared source element, and keeps it: the mapping is listed with `reason: 'lineage'` and `locked: true`. Nothing is written in the file to remember a mapping; it is read from what the placement wrote, strongest evidence first:

1. the element was created from the source element (it carries its lineage) — it is an instance of it, reconciled in full, attributes included;
2. the element holds a reference to the project element standing for one the source element refers to (the function references a mapped `AllocationRole` was given) — so a role the project's author renamed since is still found;
3. the element has the same name;
4. it is the only element the instance holds, for the only shared element the template brings.

A step pairs a source element with a project element only when neither has another possibility. An element found by 2–4 is the project's own: only what the source contributes below it is added, reconciled or removed; its own attributes and its other children are left alone, and it is never deleted by an update.

When the template drops a shared element altogether, the project element it was mapped onto stays too — the update does not remove it. It is the project's own, and so are the references it holds for the instance: what the template never gave is not the template's to take, and nothing tells an element a template mapped onto earlier from one the user made (a classification of their own, a variable for a bulk edit). Its references pointing at an element of the instance are listed as the project's own (`target-only`, a decision of their own), kept unless the consumer accepts their removal; accepted, a project variable or behaviour description left applying to nothing goes at the commit, as every container left holding nothing, the group's `sideEffects` listing it. A reference to an element the update removes goes with it, as the removal's `sideEffects` list. A shared element the placement created (it carries the template's lineage) is removed as a whole: with the change of the element it belongs to, or as a decision of its own when that element is unchanged — unless something outside the instance updated still names it or is named by it (a category classifying another instance's function or a function of the project, a role another application refers to): it then stays, and only the references the instance gave it are announced as removed and removed when accepted. `report` and `apply` read this one answer; with two instances updated in one apply, the second one's references follow the report, and a shared element left holding nothing goes at the commit.

A shared element the template brings that the instance holds nothing for (a role added by a newer template version) is resolved as on a first placement, and the consumer may choose. When the instance does hold elements that could stand for it but nothing tells which — two mapped roles with no function reference, both renamed since — none is guessed: the mapping is left undecided with `ambiguous: true` and `reason: 'none'`, and nothing is written until the consumer maps it (the instance keeps what it holds).

Both `report` and `apply` read this one answer, so an update no longer creates a second element beside the one the instantiate mapped.

With several instances of one template, each instance has its own `mappings`. `report.mappings` lists each shared source element once: the mapping still to decide when an instance has yet to be given one (a choice reaches every such instance), else the mapping the instances carry.

### Elements the project made — matched by name

An update from a newer template (`scenario: 'template'`) may add an element under an instance that the project already holds under the same parent: the same tag, the same name, and no lineage — no `templateUuid` and no `originUuid`, so nothing says it came from the template. Adding the template's element beside it would leave two elements of one name, so `report` offers a **match** instead, in `report.mappings`:

- `kind: 'match'`, `reason: 'name'`, `id` scoped to the instance (`<instance id>::<source id>`), `sourceId` the template's element, `placedFor` the instance, and as `candidates` the project's elements of that name under that parent. `canCreate` is `true`, `locked` is `false`, and the mapping follows from no other.
- **One candidate**: `mapping` is `{ existing }` by default. The template's element is not added; the project's element is paired with it.
- **Several candidates** (two roles of the project of that name): none is picked. `ambiguous` is `true`, `mapping` is absent, the report sets `needsDecisions`, and `apply` refuses (`MAPPING_UNDECIDED`, before anything is written) until the consumer chose one of the candidates. A candidate chosen for two matches is refused for the second one as not a candidate: the first choice takes it.
- **Declined** (`{ create: {} }` under that `id`): the template's element is added beside the project's, named apart where its tag holds no uniqueness rule (`EXTRA_1`). The project's own element stays as it is, listed `target-only`. The decline needs no storage: the added element carries the template's lineage, so the next update pairs it by lineage and offers nothing.

Pairing writes the template's `templateUuid` on the project's element and its `originUuid` (the template element's `originUuid`, else its `templateUuid`), then reconciles it as any element created from the template. The references that name it follow: a link to a category the template's element holds pairs with the project's own link to that category instead of being added. The children of a matched element are matched the same way, each pair a choice of its own, and a second update of the paired element lists nothing. A pair made by name raises the `element-paired-by-key` warning, with `key: 'name=<name>'`. A choice naming an element that is not a candidate is refused, by `report` and by `apply`, before anything is written.

The tags that are matched are those carrying a `templateUuid` whose name alone identifies them (or that require a name and have no other identity), below an application, a function or a substation instance, bar the levels (`Substation`, `VoltageLevel`, `Bay`): the roles, categories, functions, sub-functions and equipment of the instance. It is derived from the data model, not listed. It holds for `verb: 'asd' | 'fsd' | 'ssd'`, and not for an IED (whose elements are paired by key already), a fork, a copy or an instantiation.

### Where a template lands — the levels are mappings too

The structural levels of a template (`Substation`, `VoltageLevel`, `Bay`) are listed in `report.mappings` with `kind: 'level'`, first and top-down, each with `dependsOn` (the level above) and, as `candidates`, the elements of the project below the one the level above lands on. The element the consumer starts from (`anchor`) is a suggestion, not the answer:

- a level the anchor's own chain holds lands there (`reason: 'anchor'`);
- else the only such level below the one above (`'only'`);
- else, with several, **none is picked**: `mapping` is absent, `needsDecisions` is set and `apply` refuses until the consumer chose — a level that follows from an undecided one is undecided too;
- else it is created: under the name the consumer asked for, else its own, a level named `TEMPLATE` being named after its kind — `apply` makes it free where it lands — with `parentPath` the path it is created under, as asked for, whether that parent exists in the project or is created by the same placement. The name written is read at the mapping's `appliedRef`.

A level the template names (the unit to instantiate and what is below it) is created unless the consumer maps it onto a level of the project, which then receives the content it lacks and keeps what it holds (`projectOwned: true`). Changing where a level lands changes the candidates of the levels below it.

On an update, each instance lists the levels it already sits on (`locked`). A level the template **gained** since the instance was placed (a bay added to a voltage level typical) is listed for that instance as a choice: `id` scoped to the instance (`<instance id>::<source level id>`), `sourceId` the level, `placedFor` the level of the project the instance sits on, `mapping` `{ create: { name } }` by default (`reason: 'none'`), created under the level the instance holds above it, its name made free there. Its `candidates` are the levels of that kind the project holds there that the instance does not stand on: mapped onto one (`{ existing }` under that `id` in `resolution.mappings`), the gained level's content lands in it — what it holds is left as it is, it is not renamed and gets no lineage; `{ create: { name } }` names the new one (a value edited in the review has the last word). The report and the update read the same answer.

This holds for an SSD, and for an FSD or an ASD started **above** the level its function or application was made for: the template's levels are then listed and resolved the same way, the content lands on the level they say, and the report carries `offLevel: { templateLevel, startedFrom }`. Started at that level or below, nothing is listed and the content lands where the consumer started.

On an update the levels an instance already stands on are listed `locked`, each on the level it was created from or mapped onto.

### Scope — `targetInstance`

For the function, application and substation layers (`verb: 'fsd' | 'asd' | 'ssd'`), a `template` update takes one
optional `targetInstance`: a single element, never a list. It is a level (Substation, VoltageLevel, Bay, or any other
element that holds a function or an application), a Function or a SubFunction (`fsd`), or an Application (`asd`).
`report`, `apply` and `tx.lifecycle.update.{fsd,asd,ssd}` read it alike, and a report made for one scope is applied
to that scope only (`REPORT_TARGET_MISMATCH`, `meta: { field: 'targetInstance' }`).

| Update started from                                   | Reconciles                                                                                                 |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Substation, VoltageLevel, Bay (any level holding one) | the matched instances under that element; nothing above it or beside it                                    |
| Application                                           | that Application instance and every Function it composes or stands on, wherever they sit                   |
| Function                                              | that Function instance, with its SubFunctions                                                              |
| SubFunction                                           | the nearest instance holding it: its own Function instance, or the SubFunction itself if it is an instance |
| nothing (no `targetInstance`)                         | every instance of the template                                                                             |

- An Application spanning several bays, updated from one Bay, reconciles only its Functions in that Bay.
- An Application above the target (on the VoltageLevel, composing Functions in several bays), updated from one Bay, is
  read and never written (`asd` and `ssd` alike): only the Functions it composes in that Bay are reconciled, by the
  variants it selected, and nothing outside the Bay is written, a Function the template gained for another bay
  included (its reference is reported as not placed). Under an Application target, the other instances of the
  template only claim their own Functions: none of them is reconciled.
- An `ssd` target below the template's frame root does not reconcile that frame, and places nothing the frame gained:
  only the primaries under the target are reconciled. A consumer that wants the frame updated names the template's own
  level as `ref`. A target inside a frame instance that holds no primary of the template is refused (`no-instance`):
  the frame is evidence of an instance for a fork only, never for a template update. The refusal names the project
  element above the start (`meta.instanceAbove`).
- A `template` update of an `ssd` that starts below the level its unit sits on (a template of several units, linked or
  not), whether the project holds the placement once or twice, reconciles what the start holds and reports the warning `template-part-not-updated`
  (`reason: 'started-below-frame'`, `template`: the template's level, `instance`: the project level above the start):
  the level above and what it holds outside the start are neither compared nor changed. A fork is never warned. When
  such an update writes nothing, the Header lists no new revision of the file, since the project was not brought to it.
  An `update.ssd` run without a report follows the same rules (the refusals, the Header); only the report carries the warning.
- A `template` update of an `ssd` of several units under a `TEMPLATE` scaffolding, in a project that holds one unit
  twice under one parent the update reaches, is refused `several-instances` (`meta.instances`: every unit placed
  twice, units in template order, instances in document order). They are what is in the way, not a list to pick from: naming one as `targetInstance` is no way out. Keep one placement of the template (delete the bays of one of the placements) or hold one placement per voltage level.
- Instantiate is not scoped: a `targetInstance` it is given is not read. Fork behaves as before.
- A copy takes no `targetInstance`.
- A scoped `template` update that finds no instance in scope is refused with `TARGET_INSTANCE_REQUIRED`
  (`meta: { verb, named, reason }`), it never places a new instance. `reason: 'no-instance'`: the level holds no instance of
  the template. `reason: 'not-an-instance'`: the Function, SubFunction or Application named is not an instance of the
  template and is not inside one. An element that is none of the above is refused by the type, and at run time with
  `not-an-instance`.

### What an update keeps

A template update given no earlier version of the template (`fsd`, `asd`, `ssd`) keeps what the project added to an
instance and the template never had. Nothing tells a link the project added from one the template dropped, so the update
does not take either away on its own: the reference is listed as the project's own (`target-only`, its own decision
group), kept unless the consumer accepts its removal, and a second `report` after the `apply` lists no change for it.

This covers the references that carry no uuid of their own and that the instance holds for an element:

- links to categories (`FunctionCategoryRef`, `FunctionCatRef`), to functions (`FunctionRef`), to roles
  (`AllocationRoleRef`), to variants (`FunctionalVariantRef`), to behaviour descriptions and variables
  (`BehaviorDescriptionRef`, `BehaviorReference`, `VariableRef`, `VariableApplyTo`);
- the compositions and data links of a function (`ControllingLNode`, `SubscriberLNode`, `LNodeDataRef`, `LNodeInputRef`,
  `LNodeOutputRef`);
- the references to the primary system and its processes (`PowerSystemRelation`, `PowerSystemRelationRef`,
  `ProcessResourceRef`, `ProjectProcessReference`, `Resource`);
- the connection points of an equipment (`Terminal`, `NeutralPoint`).

A link the project added to a role of one instance of an application stays on that instance only; an application of
several instances keeps each instance's own. A role the project added to a placed application, and the allocation of an
application to a role the template retired while the project keeps it, stay too. When the project dropped that role as
well, the allocation goes with it.

Three cases still list the reference as `removed`:

1. **The template replaced the slot.** The template holds a reference of the same tag, under the same parent, that no
   reference of the instance pairs with: the template re-pointed the link, or moved a `Terminal` or a `NeutralPoint` to
   another connectivity node. The project's old reference is what the template dropped, and keeping it would double the
   link or go over the number of terminals an equipment may have. This holds even when the new reference is unrelated to
   the project's: a template that gains a link of the same tag under the same parent takes the place of the project's
   link, which is listed removed.
2. **It names an element this update removes.** An element whose lineage the template no longer holds, a function the
   update drops, or a role, a category, a variable or a behaviour description the template made for the instance and no
   longer holds: the references to it go with it, as the removal's `sideEffects` list. The reference goes whatever else
   names the element; an element another application or function still names stays, and only the references the instance
   gave it are removed. A function, a category or a role another template placed is that template's: the project's link
   to it is the project's own.
3. **The update is a fork, or has a base.** A `fork` reads the uuids of the previous revision, which a reference does
   not have, and keeps listing a reference the previous revision never held as `removed`. An IED update given the
   version it was placed from compares with that version instead (see [The base of an IED
   update](#the-base-of-an-ied-update)).

**What cannot be told apart.** Without a base version, a link the template really dropped looks the same as a link the
project added when its target stays: a link to a category that still classifies the function, or the allocation of an
application to a role the template retired and the project kept. Both are kept and listed as the project's own, never
accepted by default; the consumer accepts their removal when the template meant to drop them.

**Known limit.** The elements this update removes are found among the instance's own elements, the functions it drops,
and the roles, categories, variables and behaviour descriptions the template made for the instance (each holds a
reference naming an element of the instance). A primary element outside those, one the template drops from another part
of the project, is not among them, and neither is a satellite that holds no reference naming the instance: a reference
to it is kept and listed as the project's own, as above. A category another template placed, under which the project
also classifies a function of the instance, reads as made for the instance, and its references go unless the consumer
keeps them: nothing tells it from one the template made and retired.

### Multiple instances of one template

Several instances of one template may live under one anchor (each with a unique instance `uuid`,
sharing one `templateUuid`). `report` enumerates **every** instance and returns one
{@link ReportInstance} per instance in `report.instances`, each carrying its own `groups` and
`title`. There is **one** report holding all instances.

`report.instances` also lists what an instance holds that is reported on its own (the functions an
application composes, the primaries a placed unit holds). `report.templateInstances` lists only the
instances of the template itself that the report covers — what an update reaches: the applications
of an ASD, the functions of an FSD, the placed units of an SSD. It is empty on a first placement.

The decision map is the selector: accept the groups of the instances you want and skip the rest to
update a **subset** (e.g. 2 of 4). `apply` reconciles each instance independently, gated by only its
own groups. A UI iterates `report.instances`, labels each section with the instance `title`, and keys
the `decisions` map by `group.id` (already scoped per instance, so globally unique).

#### What the instances share

Instances of one template may share an element — an `AllocationRole`, a `FunctionCategory`, or a
`Variable` an earlier version made once for several instances — each giving it its **own** reference children (one `FunctionRef` per instance, each to
that instance's function). `report` and `apply` compare each instance with its own references only:
a reference to an element another instance holds is that instance's, never the counterpart of one
of this instance's. So when the shared element of the template gains a reference, every instance
contributes its own — the report lists it as added for each instance, and `apply` adds one per
instance, each pointing at the element of that instance.

#### What the template gains, with several instances

A function or an application the template **gains** has no instance yet: `apply` places one for each
instance of the template — a function an application gained in the bay of each instance of the
application, a primary a substation template gained in each instance of the unit. The report lists
it the same way: one first-time instance **per placement**, each with `placedFor` — the instance it
is placed for: the instance of the application, or the level the instance of the unit sits on (not
the level it lands in, which the update may be creating: `placedFor` names the same element before
and after the write) — and its own groups (their ids are scoped to it). A primary in a level the
template gained depends, in each instance, on the group adding that level there: leave the bay out
in one instance and what it holds is left out there only. The groups of the instance that refer to it (the application's new reference) list
that placement in `dependsOn`: skipping the placement while accepting the reference is refused, so a
reference never points at nothing — skip both to leave that instance as it was. Placed once only
(one instance), a first-time instance carries no `placedFor`.

Where an instance lives, a function of that lineage may already stand on its own (belonging to no
instance): that one is taken for the instance, reconciled where it sits, and listed as such. When
several qualify, nothing tells which one: `report.mappings` lists the choice for that instance — `id`
scoped to it (`<application instance id>::<source function id>`), `sourceId` the source function,
`placedFor` the application instance, `candidates` the functions that qualify — without a `mapping`,
`needsDecisions` is set and `apply` refuses until the consumer passes `{ existing }` (one of them)
or `{ create: {} }` (a new one, placed for that instance) under that `id` in `resolution.mappings`.
The report and the update read one same answer for each function, per instance.

A function or an application placed as part of a larger template carries that template's provenance,
not its own: a function an application gains gets no `FunctionSclRef`, a primary a substation
template gains no `FunctionSclRef` / `ApplicationSclRef`.

#### Links to categories

An application links to the categories that classify its functions (`FunctionCategoryRef`, by the uuid of the category).
An update from the template the instance was placed from keeps each such link on the category the instance holds,
whichever way the project came to hold it: one it already had and the placement paired by name, one chosen at the
placement, one renamed since, a sub-category (the link stays on the sub-category), a category held by a voltage level or
a bay instead of the level the application sits in, and one per instance when several instances hold their own. Such a
link is no change: `report` lists nothing for it, `apply` writes nothing, a second `report` still lists nothing, and
the categories `report.mappings` gives name the elements the links name. A newer template that gains a link to a
category the project holds lists one added link, written on that category.

A link whose function a selection of variants leaves out is left as the instance holds it, on the category the project
holds, however it was renamed; the link the instance holds in place of one the update sets aside is never listed as
removed. A link to a category that classifies none of the functions of the application is left as it is. An update does
not repair a link that already names no element.

An added link is a decision group of its own and **depends on the group that adds its category**, and through it on the
group that adds a new function the category classifies: a category added with a function travels in that function's
group. Accepting the link while that group is skipped is refused, before anything is written, with
`DECISION_DEPENDENCY_SKIPPED`, so an update never writes a link naming no element; skipping both writes nothing for the
link and the next update offers them again. With several instances the dependency is the instance's own: the groups of the instance, of the functions placed
for it, and of the functions it holds (a function several instances hold counts for each of them). Leaving the category out of
one instance does not refuse the link of another instance, whether the function is one the newer template gained or one
both instances already held. A link to a category the project already holds depends on no group.

#### Provenance after an update

An instance records the revision of the file it holds. After a template update, the instance's own
`FunctionSclRef` (`update.fsd`) or `ApplicationSclRef` (`update.asd`) names the newer file version —
its `SclFileReference` is brought to the source `Header`'s `version` and `revision` in place, one
reference per file (the references it records of other files are left). It is not rewritten when
every change the update brings to that instance is declined (for an application, to the functions it
stands on and to the functions placed for it too: a function it composes, and a free function it takes where it
stands even when the reference the update gives it to that function is declined — that function's accepted change is
written all the same); an instance the newer revision changes nothing for records it all the same. A function
or an application updated as part of a larger template keeps the references it holds (a function of an application keeps the `FunctionSclRef` of its FSD).
An SSD update — template or fork — appends the newer revision to the project's `Header > SourceFiles`
after the ones listed, unless that file version is listed already, and except a template update started below its level that writes nothing, which records none. A fork records no file on an element.

### Functional variants an instance selected

An application template may describe several variants of itself (`FunctionalVariant`s, grouped in
`FunctionalVariantGroup`s, refined by `FunctionalSubVariant`s); an element of the application marks, with a
`FunctionalVariantRef` (`update: 'add' | 'remove'`), the variants that add or remove it. A specification tool selects
one variant of each set when it instantiates the application, and keeps only what that selection leaves: the variants
not selected are gone, the markers too, and so are the elements the selection removed, the subfunctions only those
composed and the references naming them.

An update reads the selection from what the instance holds. A set of exclusive variants (an application's variants, a
group's, a variant's sub-variants) is selected when the template holds several and the instance one of them (matched
by its lineage, else its name): the instance is then compared with the template **as that selection reads it** — what
the selection leaves out is neither listed nor written, at any depth:

- the variants not selected, and the sub-variants of a variant not selected;
- every marker naming a variant of a selected set (the selection consumed it), also inside an element the update adds;
- every element the selected set excludes: one of its markers of the set removes it with the variant selected, or its
  markers of the set adding it all name variants not selected;
- every function or subfunction those elements compose (`FunctionRef`) that no element kept composes — neither it
  nor anything below it (the function the application is rooted on always is);
- every reference of the template naming, by its uuid, an element inside what is left out (a `ProcessResourceRef`, a
  `FunctionCatRef`, a `SourceRef`, an `LNodeInputRef` naming that `SourceRef`…).

A change of the template inside what the selection keeps reaches the instance as any. An element the selection would
leave out that the instance does hold is compared as any: what the project kept stands. The report lists, on the
application's instance, the template's variants not selected (`variantsNotSelected`) — a variant the template gained
since included: it is not added, and opens no decision (choosing another variant is the selection, not an update). An
instance holding several variants of a set has not selected yet (an SSD template may keep its variants for the
project to choose): nothing changes for it. A function several instances of the application compose leaves out only
what none of their selections uses; a variable, a category or a role the template holds beside the application is not
placed when it reaches it only through what the selection leaves out. A fork reads no selection: the variants of a revision of the same file are its
content.

### Placement collision resolution

When a group is accepted and its primary is **placed** (a first-time instantiate, a composed function,
or a add onto an existing instance), the engine validates it against its parent context and
auto-resolves a scoped-uniqueness collision (e.g. two children with the same `name` under one Bay →
`Prot` becomes `Prot_1`).

A collision on a key none of whose fields can be changed — an `LNode` sharing its class, instance, prefix, device
and IED with another `LNode` of the same function — cannot be told apart by numbering, and the engine never deletes
one to create the other: the apply is **refused** with `IDENTITY_COLLISION` (`meta: { constraint, fields, element,
collidesWith }`), nothing written. An update reads it once the removals of the same apply are written: a template
that drops an `LNode` and adds another of the same key, or the project's own `LNode` whose removal is accepted with
the addition, is no collision. A rename never causes one (it changes editable fields only).

The engine always **owns uniqueness**, in one format: a taken value is numbered `<value>_1`, `<value>_2`, …,
and a value that already ends with a number gets the next free one instead of a second number (`Prot_1`
taken → `Prot_2`, never `Prot_1_1`). A `values` override lets the user set an editable field (typically
`name`): the user's value is applied first, then uniqueness is re-ensured — a user name that itself
collides is still numbered, except the name of an IED placed with `collisions: 'refuse'`, refused instead
(`IED_NAME_TAKEN`). Only attributes listed in the group's `editableAttributes` are honoured.

Which values must be unique is read from the uniqueness rules of the schema (the identity constraints of
the parent's definition, read with `query.getDefinition`), as the schema writes them:

- the rules are those of the place the element sits — one tag can carry different rules under different
  parents (an equipment of a sub-function compares the names of its sub-equipments only, an equipment of
  a bay those of its sub-equipments and functions together);
- a rule that selects children directly under the element it is declared on (a selector of one step,
  not `.//`) is the one a placement renames for; a longer selector selects deeper elements only;
- a rule that reaches the whole document (`.//`, such as the uuid uniqueness on `SCL`) is left to
  validation: a placement does not rename for it;
- the compared children are those the selector's name and namespace admit: a rule that selects elements
  of another namespace than the children it is meant for selects nothing. The `LNode` rule of a
  `SubFunctionTemplate` names SCL `LNode`s while a template holds `LNode`s of its own namespace, so the
  logical nodes of a template are not renumbered;
- a value is compared only on the children carrying every field the rule reads: a child missing one of
  them is not compared.

### LNodes placed bound to a device the project lacks

An `LNode` bound to an IED names the logical node (`LN` / `LN0`) that implements it, and that logical node must be in the document. A template keeps the bindings it had: once everything is written, and before the consumer's step, `apply` looks at the implementation the run **wrote**: every `LNode`, `DOS` / `SDS` / `DAS` and `SourceRef` / `ControlRef` it created (in a level it created too), and those it updated on their binding or on a reference (a binding it copied onto an `LNode` the project held). One it only touched otherwise, a child added under it for instance, is not looked at. What names nothing in the project is released (`cleanUp.resetLNode` on those elements, see [Clean-up](./clean-up#resetlnode)):

- bound to a logical node the project does not hold → back to the specification its `LNodeSpecNaming` keeps, which keeps its values: bound to the logical node of the specification IED it is specified on when that IED holds it and no other LNode is bound to it, else assigned to no IED (`iedName="None"`, `lnUuid` removed, `ldInst` / `prefix` / `lnClass` / `lnInst` from its `LNodeSpecNaming`; without one, `ldInst` is removed and the rest kept). With an `lnUuid`, only the logical node of that uuid counts, whatever its naming says;
- its `DOS` / `SDS` / `DAS` mapped to a logical node, or its `SourceRef` / `ControlRef` naming an `ExtRef` / `ExtCtrl`, the project does not hold → that name is removed, the element stays.

A `fork` of the same file whose project holds the logical node keeps the binding. What the run did not write is left as it is, even when it names nothing. The update verbs called directly (`tx.lifecycle.update.fsd`, `.asd`, `.ssd`) release what they wrote the same way, once at their end; `tx.lifecycle.instantiate.*` called directly does not.

### The consumer's step after the apply — `resolution.afterApply`

A consumer that names what it places its own way, or wires it to something the template does not know,
does it in its own step, passed with what it resolved:

```ts
async function afterApply(tx: Scl.Transaction, { instances }: { instances: AppliedInstances }) {
	for (const { ref, placement } of instances.verb === 'fsd' ? [] : instances.applications) {
		// name only what this apply placed: a reconciled instance keeps the name it has
		if (placement !== 'placed') continue
		const name = await tx.getAttribute(ref, { name: 'name' })
		await tx.update(ref, { attributes: { name: `${name}_App` } })
		await tx.lifecycle.makeUnique({ ref })
	}
}

await doc.prepare((tx) =>
	tx.lifecycle.apply({
		...target,
		report,
		resolution: { decisions, afterApply },
	}),
)
```

- It runs **once**, after the whole apply, in the **same transaction**: what it writes is previewed
  (`doc.prepare`) and committed with the rest, and a consumer calling `apply` without a review gets it too.
  It receives the instances the apply placed or reconciled — only those it wrote to, a changed file
  reference included (see [Apply result](#apply-result)), each saying which (`placement`), so a step that names what it places leaves a reconciled instance alone. It does not run when
  nothing is written (decisions still to take).
- The engine knows nothing of what the step does. To tell a name apart from a taken one, the step calls
  **`tx.lifecycle.makeUnique({ ref })`** (`MakeUniqueParams`): the element is made unique where it sits in
  the engine's format, and the outcome is returned as data (`PlacementResolution`) — `{ status: 'ok' }`,
  `{ status: 'resolved', attr, from, to }`, or `{ status: 'unresolvable', violation }` when the key has no
  field that can be changed; the `violation` (`ConstraintViolation`) names the `constraint`, its `fields`
  and the `offendingId` of the sibling collided with.
- The step's type is exported as `AfterApplyHook`: `(tx: Scl.Transaction, { instances }: { instances: AppliedInstances }) => Promise<void>`.
- After the step, what it wrote is held to the uniqueness rules of where each element sits, as the engine's own
  writes are: an element it created, or whose key it changed (a bay it renamed, outside what the apply placed as
  well as inside), that shares a key with a sibling is numbered on the key's editable field — a name the step gives
  that is taken there is numbered all the same — and refused with `IDENTITY_COLLISION` when nothing in the key can be
  changed (two `LNode`s of one class, instance, prefix, device and IED). A collision the project held before, on a
  key the step did not touch, is left as it is.

#### The names written are read from the outcome

`report` says what is asked for, not what will be written: a name taken where an element lands is made
free by `apply`, and the consumer's own step may rename it after that. A consumer showing the final
names previews the apply (`doc.prepare`) and reads them at the elements the report leads to — a node's
or a mapping's `appliedRef`. The group's `editableAttributes` only say what the user may edit:

```ts
type EditableAttribute = {
	attr: string
	mode: 'rename' | 'free'
}
```

Wrap `apply` in `doc.prepare(...)` for a previewable, reversible dry-run:

```ts
const target = {
	verb: 'fsd',
	scenario: 'instantiate', // or 'template' | 'fork'
	sourceQuery: template.query,
	ref: { tagName: 'Function', id: 'fn-1' },
	anchor: { tagName: 'Bay', id: 'bay-1' },
} as const

const report = await doc.query.lifecycle.report(target)

const decisions = new Map<string, GroupDecision>()
if (report.needsDecisions) {
	// iterate report.instances and render each instance's groups (+ each group's
	// editableAttributes) — or allGroups(report) to flatten — collect the user's
	// accept/skip choices, and any edited values, into `decisions`
}

const prepared = await doc.prepare((tx) =>
	tx.lifecycle.apply({ ...target, report, resolution: { decisions } }),
)
await prepared.commit() // or prepared.discard()
```

### Progress

`apply` reports one progress plan on the transaction (`doc.state.progress`), whose main bar only moves forward:

| Phase                             | Share | What runs                                                           |
| --------------------------------- | ----- | ------------------------------------------------------------------- |
| `Checking the report…`            | 1/20  | the checks of the report and the decisions, the update's bases      |
| `Writing the template…`           | 17/20 | the write: its clones and type imports show as the sub-bar (`step`) |
| `Releasing implementation links…` | 1/20  | what was written naming an implementation the project lacks         |
| `Running the consumer step…`      | 1/20  | `resolution.afterApply`, when given                                 |

A nested op's caption, when it has one (a type import's `Importing <type>`), shows instead of the phase's. The plan
runs through `tx.progress.runInPlan`: when `apply` returns or throws, the progress stack is back as `apply` found it
(apply's plan and any plan left open inside it gone, a caller's own plan back on top), whoever catches the error. A
`resolution.afterApply` that opens a plan of its own closes it in a `finally`, whether it returns or throws: left
open, it would take apply's last step until apply ends.

The commit runs after the transaction body, with its own plan: alone in a transaction, apply's bar ends and the
commit's starts. To keep both in one bar, open a plan in the body around `apply`: apply and the commit then nest under
it, the main bar is yours, and the caption is that of the deepest plan open (apply's phase, or the clone running).

```ts
await doc.transaction(async (tx) => {
	tx.progress.plan({ steps: 2, label: 'Placing the template…' })
	tx.progress.nextStep()
	await tx.lifecycle.apply({ ...target, report }) // 0/2, apply's phases and clones nested
	tx.progress.nextStep('Saving…') // 1/2: the commit nests under it
})
```

### Presentation scope

`presentationScope(target)` is a small, layer-derived descriptor a UI can use to render the merge as a **structural tree**: where to root it, which top-level SCL sections are irrelevant to the layer, and which to include alongside the rooted subtree. For `fsd` / `asd` it roots at `Substation`, includes `DataTypeTemplates` (a sibling of `Substation` that the layer references), and omits `Communication` and `IED`. For `ssd` it roots at `Substation` too and includes `DataTypeTemplates`, `IED` and `Communication` beside it, omitting nothing: a substation template may carry the IEDs its LNodes are bound to, with their communication. For `ied` it roots at `SCL`, omitting and including nothing: an IED reaches its data types, its communication and the functions its logical nodes implement.

```ts
import { presentationScope } from '@dialecte/scl/v2019C1'

const { rootTag, omit, include } = presentationScope(target)
// { rootTag: 'Substation', omit: ['Communication', 'IED'], include: ['DataTypeTemplates'] }
```

## `tx.lifecycle.update.fsd`

Access via `tx.lifecycle.update` inside a `doc.transaction()` callback.

`fsd({ sourceQuery, functionRef, targetParent })` reconciles a project against a (possibly newer) FSD:

- if the target already holds an instance of this Function (an element under `targetParent` whose `templateUuid` equals the source Function's `uuid`, carrying the tag the placement writes: a `SubFunction` under a function or a subfunction, else a `Function`), reconcile the updated template onto it;
- otherwise instantiate it fresh (via [`instantiate.fsd`](./instantiate#fsd)).

This unifies instantiate and update — instantiation is the first-time case of update. It returns its roots, each an `AppliedInstance` (`{ ref, placement }`): given decisions, the functions it wrote, as `apply` returns them in `instances.functions`; without, every function it placed or matched (see [Apply result](#apply-result)). The read-only counterpart `doc.query.lifecycle.report({ verb: 'fsd', sourceQuery, ref: functionRef, anchor: targetParent })` returns a `DiffReport` (see [Engine](#engine)) without mutating.

## `tx.lifecycle.update.asd`

`asd({ sourceQuery, applicationRef, targetParent })` reconciles a project against a (possibly newer) ASD — the same engine one layer up, proving `engine.reconcile` is layer-agnostic. It runs two layers in order:

1. **application layer** — reconcile the `Application` subtree (roles, allocation refs, attributes);
2. **function-layer cascade** — _verbs compose verbs_: treat every composed Function the ASD references as an FSD to update and delegate to `tx.lifecycle.update.fsd`, **per instance of the application**:
   - the functions an instance refers to are its own: each is reconciled where it sits, whichever bay that is — not only those under the ASD anchor;
   - a function **added** by the newer ASD is new to every instance: each instance the update writes to gets its own, on the level that instance lives on (the bay of its other functions), and its new references point at it. A function of that lineage already standing there on its own, belonging to no instance, is taken instead of a new one; with several, the consumer chooses (see above);
   - a function that belongs to no instance is reconciled when it sits where the consumer started;
   - a function an instance composes that the newer ASD **no longer composes** is removed with the reference to it (unless the larger update reconciles it as a standalone function — a substation scope's, an IED's specification: then it is updated as such): the report lists its removal as a group of its own that depends on the group removing the reference. It is kept, and not listed, while another application of the project still composes it (functions may be shared by several applications), and when it records a function file of its own (placed from that file, not as part of the application). In a fork, the previous revision decides as for any element (`baseQuery`).

It returns `{ applications, functions }`, each root an `AppliedInstance` (`{ ref, placement }`): given decisions, the roots it wrote, as `apply` returns them; without, every root it placed or matched (see [Apply result](#apply-result)). The read-only counterpart is `doc.query.lifecycle.report({ verb: 'asd', sourceQuery, ref: applicationRef })`.

> Cascade principle: an update layer = reconcile its own subtree **+** for each referenced child-layer root, delegate to that child layer's update verb with the child's own resolved structural parent. `update.ssd` below applies it one layer up.

## `tx.lifecycle.update.ssd`

`ssd({ sourceQuery, scopeRef?, targetParent, scenario, baseQuery?, report, decisions, keepNameTypesFrom, collisions?, inputProposals?, takeOver?, fileType? })` reconciles a project against a (possibly newer) SSD — the topology layer, cascading down to `asd`/`fsd`:

- **first-time** — the project holds no instance of the scope yet — no level the scope was placed on, and no instance of a scope primary (any `Application` or standalone `Function` under the scope) — or `scenario: 'instantiate'` — delegates whole to [`instantiate.ssd`](./instantiate#ssd), so the source is recorded **once** at document level, exactly like the direct verb (not scattered per primary), with the type of file the report read (`fileType`, an SSD or an SCD; default `SSD`). Given a report, the IEDs it carries that the decisions accept are placed with the scope ([placing the carried IEDs](./instantiate#ssd)), named as `collisions` says, their inputs from IEDs not carried bound as `inputProposals` chooses;
- **reconcile** — an instance exists: 0. **IED copies** — a `template` update of a substation template carrying IEDs first reconciles, for each instance of the unit it covers, the IED copies the template's LNodes are bound to, each through the IED update (`reconcileIed`, lineage correlation; the copy's entry for the project's own file stays the project's, as an update from an IID leaves it, see [An IED](#an-ied-—-verb-ied)), so what an instance then gains binds to its own copy (each instance is updated on its own after it). A copy is found per instance by the template IED's lineage (`templateUuid`) and its tie to that instance's LNodes, never by name. The report lists each updated copy as an IED instance (after the topology's), and says what it leaves out as warnings: `ied-not-in-instance` (`reason`, `source`, `instance`, `implementedBy`) for an IED the instance holds no copy of (`absent`: skipped at the placement or deleted — **never added again**) or several copies of (`ambiguous`: none is chosen, none written); `ied-changes-not-applied` (`reason`, `ied`, `source`, `instance`, `implementedBy`, `changes`) for a copy left as it is, with what the template would have changed in it (`changes`: its additions, removals and changes, never an element the project added to the copy; an element the engine cannot trace to the template is the project's; given the previous revision (`baseQuery`), an element the template dropped is listed as `removed`): `replaced-by-real-ied` (a real IED now implements what the S-IED specifies), `real-ied` (the template's IED is a real device's: its update is the ICD's), `ied-frozen` (the copy's engineering right, `fix` or `dataflow`, freezes its data model here). An IED the newer template gained is listed `ied-not-in-instance` too, not placed. A real IED is never written by this update. What a copy's update would change in **another** IED (an input naming a logical node it drops) is listed in `report.otherIedImpacts` and its groups wait for a decision (`changes-another-ied`), as in the IED update. Only a copy the report listed as an instance of its own is written (applying a report writes what it showed); a copy that is itself a real IED (an ICD/IID source) is `real-ied`, never written; a copy tied to several instances is updated once and each instance binds what it gains to it.
  1. **topology frame** — reconcile the scope's **own** structural content (`Substation`/`VoltageLevel`/`Bay` attributes, `BayType`, equipment) via `reconcileTopologyFrame`, matched to the instance by its stamped `templateUuid` lineage — rename-robust, so a renamed Bay still matches. The fn/app tags are a **boundary** here, excluded from this pass and left to the cascade below;
  2. **application cascade** — each `Application` under the scope, via [`update.asd`](#tx-lifecycle-update-asd) (which itself cascades to its composed Functions);
  3. **function cascade** — each standalone `Function` (not composed by any `Application`), via [`update.fsd`](#tx-lifecycle-update-fsd).

A part added by the newer SSD is instantiated; an existing one is reconciled — never blindly re-added. An application or a function on a level of the unit that the newer SSD **dropped** is removed — the update replaces the unit's applications with the newer ones: the report lists each removal as a group of its own, scoped to the level's instance. A function's removal depends on the removal of the dropped applications composing it. Only what sits on the unit's own levels counts: a level placed there by another template (a bay-typical in a voltage level) or a level of the project the unit was mapped onto keeps what it holds. A level of the instance the newer SSD does not hold — one it dropped, or one another template placed there — is listed as the project's own (`target-only`), kept unless its removal is accepted. A function another application of the project still composes is kept and not listed, as is an element recording a file of its own (an ASD or FSD placed there on its own). In a fork, the previous revision decides (`baseQuery`): without it they are listed as the project's own and kept. An SSD with no application or function (levels and equipment only) is updated like any: the level it was placed on is its instance.

It returns `{ applications, functions, ieds }` (`ieds`: the carried IEDs a first placement placed, the IED copies an update reconciled, listed as it matched them whether or not decisions wrote to them), each root an `AppliedInstance` (`{ ref, placement }`): given decisions, the roots it wrote, as `apply` returns them; without, every root it placed or matched (see [Apply result](#apply-result)).

The read-only counterpart is `doc.query.lifecycle.report({ verb: 'ssd', sourceQuery, ref, anchor: targetParent })`, assembled the same way: the topology frame's own diff plus the union of the per-primary `reportAsd`/`reportFsd` reports, merged into one `DiffReport` so the groups of `report.instances` cover the whole scope and the fast/full classification holds across it.

::: info `ref` is the acted-upon scope
For `verb: 'ssd'`, `report`/`apply` act on the element `ref` names (same resolution as [`instantiate.ssd`](./instantiate#ssd)): a named `Substation`, `VoltageLevel` or `Bay` is the scope — a named `Bay` places that bay alone (a partial placement). The `TEMPLATE` scaffolding is resolved only when `ref` names it: it is walked down `Substation → VoltageLevel → Bay` to the first level holding a named element. Several units at that level under a `TEMPLATE` scaffolding, joined by a reference (a terminal of one on a connectivity node of the other, an input of one fed by the other, any reference the registries know) or not, are **one template**: they are placed and updated together, rooted at the `TEMPLATE` scaffolding holding them, which lands (as a level above a unit does) on the project's level of its kind, each of their levels where its level mapping says (the Map step); the report lists them in `scopeUnits`. A `ref` naming one of them is a partial placement: that unit alone, with the units linked to it, is placed and updated, and the others are left out. An update whose `ref` names the scaffolding, or none, on a project that holds only a partial placement widens it: the sibling units the project lacks are reported as added groups. Several named substations and none chosen: the report is refused with `SSD_SCOPE_AMBIGUOUS` (`SCL2003`), `meta.candidates` listing one per substation (`{ tagName, id, name, linked }`) — a consumer offers them to choose from and asks again with the chosen one as `ref`. A level holding named elements and an element named `TEMPLATE` beside them is refused, whatever `ref` names, with `SSD_TEMPLATE_BESIDE_NAMED` (`SCL2025`). A `ref` the template does not hold is refused with `TEMPLATE_ROOT_NOT_FOUND`; a level holding several elements named `TEMPLATE` with `SSD_TEMPLATE_NOT_UNIQUE` (`SCL2009`). A terminal or neutral point of the placed content written by path only, with no uuid — its path names a node the template does not hold, a bay of another template — is not written, on a first placement and on an update alike, whether it belongs to a level's equipment or to the equipment of a function placed with it; a reference by uuid to an element the placement leaves out is not written either, wherever it is met: in the placed frame, in a role (an allocation of a function another application holds), a category (a classification of a function not placed), a variable or a behaviour description (an application to an element not placed), on a first placement and on an update. The report lists each in `warnings`: `{ code: 'reference-not-placed', reference, attribute, path? }` (the template's reference element, the attribute naming its target, the path written). A terminal on the predefined `grounded` node, which no file declares, names the grounded node of its bay as placed, with that bay's level names.
:::

## `tx.lifecycle.update.ied`

`tx.lifecycle.update.ied({ sourceQuery, baseQuery?, iedRef, anchor, fileType, scenario?, targetInstance?, report?, decisions?,
keepNameTypesFrom?, takeOver?, collisions? })` updates the IED of the project placed from a template ISD or an ICD with a
newer version of it (`scenario: 'template'`, the default; found by lineage, else started from `targetInstance`), or the IED of an open ISD with another version of it (`scenario: 'fork'`, see
[An IED](#an-ied-—-verb-ied)),
as `apply` does for an IED's report (see [An IED](#an-ied-—-verb-ied)), or places it when the project holds none
([`instantiate.ied`](./instantiate#ied)), following `collisions` for a name another IED of the project holds: a fork
refuses it by default with `IED_NAME_TAKEN`, `collisions: 'number'` numbers it, and a name given in the decisions
(`values.name`) is placed; such a placement reads the report's decisions for the name only (to decide its groups, use
`report` and `apply`). Updating an IED the project holds, given a report and decisions, a group waiting for a decision
left out is refused (`DECISION_REQUIRED`) before anything is written. Without them, it writes everything the revision brings, a change to
another IED with its cleanup included: run `report` first to see and decide what would. A report given runs this update
only if made for it: an ICD reported with no scenario and no `targetInstance` places a new IED (`instantiate`), and is
refused with `REPORT_TARGET_MISMATCH` (`meta: { field: 'scenario' }`) before anything is written; report with
`scenario: 'template'` (or the `targetInstance` to update) instead.

A report given is compared whole, once, before anything is written, as `apply` compares it: `base`, `scenario`,
`targetInstance`, `collisions`, `connectionLandings`, `leftOut` and every other field of its target
(`REPORT_TARGET_MISMATCH`, `meta.field`), for an update of an IED the project holds as for a placement. Two behaviours a
caller may see: `collisions` is compared on an update too, and a report carrying no target is refused with
`field: 'report'`. A source with an extension no IED is placed from is refused with `OPTION_NOT_AVAILABLE`, as `apply`
does.

Returns the IED, `placed` or `reconciled`.

## Satellites

A **satellite** is an element that lives **outside** the transplanted subtree but is linked to it by a UUID reference, so it must travel with it across every verb (extract, instantiate, update, report, apply). The verbs carry satellites automatically — there is no separate API to call.

### Two kinds

- **Layer-specific** — found by a layer-owned reference edge:
  - `FunctionCategory` (function layer) — a classification that **references into** the function via `FunctionCatRef.functionUuid` (reverse ref); lives at Substation / VoltageLevel / Bay level.
  - `AllocationRole` (application layer) — an IED role the application **references out** to via `AllocationRoleRef.allocationRoleUuid`.
- **Cross-cutting** — apply to **any** element in **any** subtree, found generically for every layer primary:
  - `Variable` — sets attributes/values on the elements its `VariableApplyTo.elementUuid` points at. A Variable may target **any** SCL element, so discovery is not limited to a fixed element set.
  - `BehaviorDescription` — documents the behaviour of the `LNode`s its `InputVar` / `OutputVar.lnodeUuid` reference.

  A cross-cutting satellite that lives **inside** the subtree is carried by the normal clone/diff; only external ones are handled as satellites — and those an application's roles refer to (`VariableRef`, `BehaviorDescriptionRef`), which travel with the application whatever they apply to, placed whole, their references naming what the placement places or the level of the template it lands on (a variable then applying to nothing is not placed, nor the reference to it, and the report warns: `satellite-not-placed`; one inside a function the application stands on is the copy that function holds, or, when it holds none, not placed and warned the same). One a level of a substation template holds — its bay, a voltage level, an equipment, an equipment function — is no part of the frame's own content: it travels with the unit like an external one, placed in the element holding it.

A satellite's references name only what the operation places or the instance holds — its **scope**: the function and what it holds, the application and the functions it composes, the unit of an SSD, but what the consumer or the instance's selection of variants leaves out. A reference of the template's satellite naming an element outside that scope (a category also classifying a function the operation does not place, a role allocating a function of another application, a variable applying to another function) is neither listed nor written, by `report`, `apply` and the instantiate verbs alike: it would name nothing in the project, or what another placement placed. A reference of that kind the instance already holds is compared as any.

### On `report` — companions, never independent

Each satellite's change folds into the **primary's** decision group as a read-only companion. Satellites are never independently decidable: accepting a group applies the primary **and** its satellites atomically; skipping applies neither. You cannot accept one side of a tightly-linked pair and leave the other broken.

A first placement places each satellite once, and lists it once: with the primary of the placement holding it, else with the first it applies to; else, in an SSD placement, with the frame — what applies only to the levels of the unit, what they hold applying within the placement —, even when an application's role refers to it; else, one an application's role refers to, with the application (a function the application stands on is none: one applying to it only is the copy the project holds, or not placed and warned). A role's reference to a satellite another group lists makes the application's group depend on that group. Its references name what the whole placement places; one landing on a project element a copy of the satellite the project holds already applies to is left out, and a variable left with none is not written — the role names the project's copy.

The companion preserves the satellite's **structure**: when a change is nested inside a container that already exists in the target (e.g. a new reference added into an existing `FunctionCategory` / `SubCategory`), the existing container rides as the companion — anchored to its instance — carrying the added element **in place**, so a consumer can show and couple the addition against the real container rather than as a detached node.

A satellite whose only differences are changes the update keeps (a behaviour description's file, a variable's value: [kept changes](#decision-groups-full-track)) opens no decision: its node is listed in the primary's `tree`, with its `keptAttributeChanges`, and counted in `report.summary.kept`.

::: info A first placement contributes its own references
A shared satellite container (a category, a role) a first placement lands on may already exist (a previous placement created it, or the project made it), but each placement owns its **own** per-instance reference children — whatever the scenario, an update placing a function where it has no instance included. So a reference into an already-existing shared satellite is reported as **added** (the container itself is matched and contributed to), never a no-op — unless the project's container already names the very element it names (one a source element was mapped onto): then it is not written twice. The report and the apply read one rule: [the contribution](#contribute-—-a-first-placement-onto-a-shared-element).
:::

### On `apply` / `update` — a 3-way merge

A layer-specific satellite is a shared element: where a source satellite lands is the answer of its [mapping](#shared-element-mappings), read by the report and by the apply. A cross-cutting one is the instance's own: it lands on the one the instance holds for it, else a new one. For each satellite the update verb does one of:

- **add** — the newer template references a satellite the instance holds nothing for, and its mapping resolves to a new element (a `Variable` / `BehaviorDescription`: always, one of the instance's own) → clone it at its structural level and stamp instance lineage (so a newly-referenced `AllocationRole` / `Variable` travels on update, not only on first-time instantiate);
- **reconcile in place** — the element the instance holds for it → reconcile it: in full when it was created from the template, only what the source contributes below it when it is the project's own;
- **delete** — the satellite **element** was removed from the template → delete the instance's one; while something outside the instance names it or is named by it (another instance's function, another application's reference), only the references the instance gave it go. A satellite of the project's own (no lineage) is not the template's: it stays, and its references into the instance are listed as the project's own, removed only when accepted. The report lists exactly that.

::: warning Catalog persistence — un-referencing is not deletion
`FunctionCategory`, `AllocationRole`, `Variable` and `BehaviorDescription` are **catalog / documentation** elements: a category classifies many functions, a role is shared for harmonization, a variable targets many elements of its instance. So **un-referencing a satellite does not delete it** — only removing the element from the template does. Dropping the _link_ (e.g. a removed `AllocationRoleRef`) removes only the reference element and leaves the catalog element in place.
:::

## Engine

The update verbs are built on two engine primitives in `extensions/lifecycle/engine`.

### reconcile — apply-core

`reconcile(tx, { sourceQuery, sourceRootRef, instanceRootRef, matchKey, identityMode, bumpsCollisions, removalBase, namesFollow })` reconciles an updated template subtree **onto** an existing instance, with the fields of the scenario's policy (the verbs derive it, `scenarioPolicy`). Elements match by the scenario's key: `templateUuid` (= the source element's `uuid`, immutable across template versions), `uuid` for a fork:

- matched element → update its user-visible attributes in place, and its text when it holds text only (no element child on either side: a `BayType`, an `IEDName`), its surrounding whitespace aside. The vendor data a matched element holds in an SCL `Private` (which the compared trees otherwise see through) is compared wrapper by wrapper: each wrapper of the template is paired with the instance's wrapper of its `type`, in order (twins of one `type` are paired in order and the report warns, `identical-elements-paired-in-order`). A wrapper holding text, nothing or XML of another namespace is compared whole: its text, its other attributes (a `source`) and, holding XML, its content (`contentReplaced`, the elements never listed one by one); accepted, the template's replaces the project's in place. A wrapper the instance lacks is added, an empty one too, with its content. A wrapper only the instance holds is removed when the template's IED writes that `type` elsewhere (the device's own data, which the new version dropped here; a `type` found elsewhere in the file is not the device's), accepted as any removal, and left alone, unlisted, otherwise (another tool's or the project's). Given the version the IED was placed from, a dropped wrapper the project changed is `removed-but-changed`, one the project deleted and the new version changed `deleted-but-changed`, and one the project deleted that the new version left as it was stays deleted. A wrapper holding the extension's own elements (`eIEC61850-6-100`) is walked element by element as ever. Each wrapper is a node of its own, decided as an attribute change is;
- new source element → add its subtree (via [`transplant.deep`](./transplant) + `identity.writeIdentity` stamp), then auto-resolve a name [collision](#placement-collision-resolution) on the added element against its instance parent. An element the template holds inside a transparent wrapper (a `Private`, which the compared trees show through) is added inside the instance parent's wrapper of the same `type` — the one it holds, else a new one with the template wrapper's attributes —, never beside it;
- instance element whose template lineage is gone from the source → delete — except a level of the topology (a `Substation`, `VoltageLevel` or `Bay`) in a template update: its lineage names the template level it was made from, not the template that placed it, and another template placed in a level of the unit carries one too. Such a level is **target-only**, kept unless its removal is accepted (a fork given its previous revision removes a level that revision held);
- instance **reference** element (a uuid-less link such as an `AllocationRoleRef`) with no matching source child: in a
  template update given no earlier version it is the project's own, **target-only** and kept unless its removal is
  accepted, see [What an update keeps](#what-an-update-keeps); it is removed when the template holds an unpaired
  reference of the same tag under the same parent, when it names an element the update removes, and in a fork. An IED's
  data-flow reference (`FCDA`, `ClientLN`, `IEDName`, `Association`, `KDC`, `ServerAt`) with no matching source child is
  **target-only** instead (next line): nothing tells one the template dropped from one the project added.
- instance element with **no** template lineage that the pipeline did not create (an author-added element such as a `DOS`/`DAS` added to an `LNode` after instantiation) → **target-only**: reported as its own decision group defaulting to keep, preserved by default and deleted only when that group is explicitly accepted. What the pipeline itself creates (naming and provenance: `LNodeSpecNaming`, `FunctionSclRef`, `ApplicationSclRef`, `SclFileReference`) and the elements of the tags the consumer names in `resolution.consumerManagedTags` are excluded, and the transparent `Private` wrapper is unwrapped.

Because the instance is already in instance-space, comparing template to instance is clean once identity and the project-owned `name` are excluded (a fork compares the `name` too: its names follow the revision, `namesFollow`) — no attribute-suppression heuristics. A type reference (`lnType`) is the exception: an id of each document, compared by the type it names (see [Decision groups](#decision-groups-full-track)); a matched element whose type changed is pointed at the type the template's closure resolves to, imported once the reconcile is done.

`reconcile` returns the clone mappings of what it added (each source record and the copy made of it).

#### References added by an update

An element the update adds may refer to an element outside the subtree it was added with: a function the same update instantiates, a satellite it creates, or an element the instance already holds. Once everything the update adds to an instance exists, the update verbs repoint those references (`repointAddedReferences`): the uuid is replaced by the uuid of the project element and the path is rebuilt, exactly as on a first instantiate. A tuple reference (a data set entry or an input naming a logical node) is repointed the same way, its names written from the element it now names; an LNode's binding is left to the binding rules.

The project element is the one carrying the source element's lineage. When the template was instantiated several times, several elements carry it: the one the instance contains or already refers to is taken, so each instance points at its own elements. A reference that cannot be told apart is left untouched.

### diff — report + classify

`diff({ sourceQuery, targetQuery, sourceRootRef, instanceRootRef })` is a **pure query** that produces a `DiffReport` without mutating:

```ts
type DiffReport = {
	instances: ReportInstance[] // one entry per matched instance (both layers for an ASD)
	needsDecisions: boolean
	summary: {
		added: number
		removed: number
		modified: number
		moved: number
		kept: number
	} // moved: elements put under another parent; kept: changes listed, not applied
	mappings: ReportMapping[] // where each shared source element lands — one entry per source element
	templateInstances: AnyRefOrRecord[] // the instances of the template itself the report covers; none on a first placement
	offLevel?: { templateLevel: string; startedFrom: string } // set when started above the level the template was made for
	revisionBase?: 'given' | 'absent' // a fork's report: whether the previous revision of the file was given
	scopeUnits?: ReportedElement[] // an SSD's units placed together: the one named and those linked to it
}

type ReportInstance = {
	rootRef?: AnyRefOrRecord // the instance root; omitted for a first-time instantiate
	placedFor?: AnyRefOrRecord // a first placement made several times: what this one is made for
	title: string // human label (e.g. "Prot" vs "Prot_1")
	linked: boolean // recognised as an instantiation of the loaded template
	upToDate: boolean // nothing to apply for this instance (no groups); it may still carry kept changes
	tree: DiffNode // full diff tree for this instance (unchanged context included)
	groups: DecisionGroup[] // this instance's accept/skip units
	mappings: ReportMapping[] // where the shared source elements this instance refers to land
	variantsNotSelected?: AnyRefOrRecord[] // the template's variants an application instance did not select
}
```

Matched by the scenario's key (`templateUuid`, `uuid` for a fork), same-space attribute compare. **Classify** decides the track: no instance = first-time instantiate = **fast** (headless); an existing instance with any change = **full** (needs decisions). This is the report a headless/review wrapper consumes to route fast vs full.

### contribute — a first placement onto a shared element

What a first placement brings into an element the project already holds — a role or a category its mapping lands on, the own content of a level of an SSD mapped onto the project's — is poured by one rule, `contribute`, that the report reads as a dry diff (`describeContribution`) and a copy will write too:

- a container lands on the child the project holds for it — carrying its uuid as lineage anywhere below, else of its name — and nothing the project holds is rewritten, whoever made it;
- a reference is the placement's own: added, unless the child it lands beside already names the very element it names (an element a source element was mapped onto); one naming what the placement does not place ([its scope](#two-kinds)) is not written, nor what the consumer left out;
- what it adds is finalized with the rest of the placement: a reference to an element it places elsewhere names that element.

Pairing is [the shared matcher](#child-matching-—-one-shared-matcher)'s, so the review and the write pair the same children.

### Child matching — one shared matcher

`reconcile` (apply) and `diff` (report) pair a source child to its instance child through **one** shared matcher (`matchChild`), so the preview and the write always agree on which elements correspond:

- **identified** elements match by their lineage under the scenario's key (`templateUuid`, `uuid` for a fork), guarded to the same tag — a placeholder `templateUuid` reused across unrelated element types (see [`checkTemplateUuids`](#identity-integrity-—-checktemplateuuids)) never matches across types;
- a uuid-less **reference** link (e.g. `FunctionRef`, and an IED's bare tuple references with no uuid of their own and nothing but text or vendor data inside: `FCDA`, `ClientLN`, `IEDName`, `Association`, `KDC`, `ServerAt`) matches by its reference identity — the target it points to, brought back to the source by the same key: its target's `templateUuid`, or for a fork the target's `uuid` itself — never by tag position. A reference whose uuids disagree is the project's own and the template's is new: listed `removed` and `added` (or kept, in a shared element; an IED's data-flow reference is listed `target-only`, kept unless its removal is accepted, and `added`). A project authored with placeholder lineages asks for more with `resolution.referencesByName: 'placeholders'`: such a reference then pairs by the names of what both name, but only where the project's target carries a lineage [`checkTemplateUuids`](#identity-integrity-—-checktemplateuuids) flags (`cross-type-template-uuid` or `template-uuid-type-mismatch`), read once per report and per apply. Each pairing made so is marked on its node (`DiffNode.pairedByName`, the placeholder) and listed in `report.warnings` (`ReportWarning`, code `reference-paired-by-name`); a shared element whose only news is such a pairing is listed with the instance's tree;
- an IED's tuple reference with no uuid of its own (`FCDA`, `ClientLN`, `IEDName`, `Association`, `KDC`, `ServerAt`, `ConnectedAP`, `GSE`, `SMV`) adds to the target it names what tells apart two naming the same target: a data set entry's `doName`, `daName`, `fc` and `ix`, a report client's `apRef`, an association's `associationID`; two entries selecting different data on one logical node never pair with each other. A report client's `apRef` is optional when its IED has one access point: a template client written without it and the project's written with it are two clients. One naming nothing by uuid (a GOOSE receiver naming an IED outside the file) pairs with the project's reference naming nothing by uuid that gives the same names, an `IEDName`'s text among them, never by position; one naming its target by uuid that no project reference names pairs with the project's written without a uuid that gives the same names. Two such references naming the very same thing (the same entry twice in a data set) are paired in order: each such pairing is marked on its node (`DiffNode.pairedAmongTwins`) and listed in `report.warnings` (`ReportWarning`, code `identical-references-paired-in-order`); references naming two instances of one template element are not twins;
- a uuid-pair reference naming nothing by uuid (a `DOS` of an LNode no device implements, a `FunctionRef` written by path only) matches by its key (`keyFieldsOf`: a data object's `name`, a `SubscriberLNode`'s `inputName` with its `pLN`, a `ControllingLNode`'s `outputName` with its `pLN`), else by the path it writes, among the instance's references naming nothing by uuid; a `SubscriberLNode` or `ControllingLNode` that writes a path is paired by that path first, then by its key; never by position;
- any other uuid-less element matches the instance sibling of the same key (`keyFieldsOf`: the schema's identity fields — a `DAI`'s `name` and `ix`, a `P`'s `type`, a `Label`'s `id` and `lang` —, else a supplement: a `Val`'s `sGroup`, an `SclFileReference`'s `fileType`, `fileName` and `fileUuid`, a `DOS`'s `name`, a `SubscriberLNode`'s `inputName` and `pLN`, a `ControllingLNode`'s `outputName` and `pLN`). No sibling of that key: no match, the template's element is `added` and the instance's is the project's own (`target-only`), never one written over the other. The same key twice is paired in order, marked (`DiffNode.pairedAmongTwins`) and listed in `report.warnings` (code `identical-elements-paired-in-order`). An element with no key of its own (a singleton such as `Server`, `LNodeSpecNaming`) is the one there is, else the next in order;
- in an IED, an element whose lineage names nothing the template holds — an IED file without uuids imported again, its elements given other uuids by the import — matches, before the walk, the instance element of its key under its paired parent (for a tag without key, only one the schema holds once: an `LN0`) whose lineage names nothing the template holds either; references naming it then pair through it. Never the IED itself, never outside an IED (elsewhere a uuid is the element's identity for its life). Marked on its node (`DiffNode.pairedByKey`, the key) and listed in `report.warnings` (code `element-paired-by-key`); `apply` writes the template element's uuid as its `templateUuid` (a fork keeps its own uuid and lineage). An `ExtRef` has no key of its own: an input offered for later binding (it writes `intAddr`) is paired by `intAddr`, `pServT`, `pLN`, `pDO`, `pDA`, any other by its source (`iedName`, `ldInst`, `prefix`, `lnClass`, `lnInst`, `doName`, `daName`) and its service (`serviceType`, `srcCBName`). Several instance siblings of one key are paired in order, marked (`DiffNode.pairedAmongTwins`) and warned of (`identical-references-paired-in-order`).

The name plate revisions `paramRev` and `valRev` (`INT32`, the `xs:int` bound read from core's value check) are raised by 10000 as before, up to `2147483647` included. A raise that would pass it, or from a revision that is no integer `INT32` holds, is not made: the project's value stays (the newer version's revision, lower or higher, is not written either: listed in `keptTextChange` with reason `revision-not-raised`) and the node of the `Val` carries `revisionNotRaised` (`revision`, `value`, `refusal`, `invalid` or `overflow`), listed once per name plate in `report.warnings` (code `revision-not-raised`, `reference`, `attribute`, `value`, `refusal`). Set it by hand.

A data set's entries are sent in the order it lists them: a matched `DataSet` whose entries the template lists in another order than the update would leave them (the paired entries where the instance holds them, the template's new ones after them; the project's own aside) is `modified` with its `orderChange` (`{ tagName: 'FCDA' }`). `apply`, its group accepted, writes the template's order, each entry of the project's own right after the entry it followed (first when it followed none); the entries take new records, and the copies `reconcile` returns name them. When an entry of the data set is added, removed or put in another order, `apply` raises by 10000 the `confRev` of each report, GOOSE and sampled value control block naming it, listed on the data set's node (`confRevBumps`, before and after), the project's own blocks included, except one the template no longer holds anywhere in the IED (a block it moved to another logical node is still its). A block the template raises above it itself takes the template's value: its raise is listed for when its own change is skipped (`onlyIfBlockSkipped`), written only then. A counter that is no unsigned 32-bit number (a report control stating none included, `confRev` being required there; a GOOSE or sampled value control stating none has nothing to raise), or that 10000 would take past its limit, is not raised: listed on the data set's node (`confRevNotRaised`) and in `report.warnings` (code `conf-rev-not-raised`, `value`, `refusal: 'invalid' | 'overflow'`). The control blocks a delete cascade (a commit hook) or the update's deleted-data referrers raise leave such a counter as it is too, each told by a preview made with the same decision: a removal's `sideEffects` list the block `conf-rev-not-raised` beside its `cleared` (a data set that goes, one left without its last entry, or one that stays and loses entries), and the node of an entry the update's deletion of data removes carries `confRevNotRaised`, so `report.warnings` holds the `conf-rev-not-raised` warning. An entry of the project's own the template lacks is kept (`target-only`): when its removal is accepted, `apply` raises the revisions though the report, written before the decision, lists no bump. A control block's `confRev` only rises: a template's lower than the project's is listed as kept (`keptAttributeChanges`, reason `conf-rev-only-rises`), never written.

Because both sides share this matcher, `apply` can no longer pair a child differently from the `report` that gated it: the apply path carries the same cross-type guard and reference-identity matching as the report.

**An update from the file the instance was placed from offers nothing for placeholders, behaviour variables and trimmed reports.**

- A `SubscriberLNode` or `ControllingLNode` naming a logical node and no process resource pairs with its own copy by its name and `pLN`, so the report lists no group and the apply writes nothing. Two placeholders of one name and one `pLN` cannot be told apart: they are paired in order and listed in `report.warnings` (code `identical-references-paired-in-order`), which is all a same-file update can still say.
- A changed `pLN`, and a resource the project cleared or moved to another, read as one placeholder removed and another added, as they always did. A resource the project set on a placeholder the template leaves unnamed is kept. A newer template that clears a resource it named leaves the project's resource in place: no group is listed.
- An `InputVar` or `OutputVar` repeating the uuid of its own logical node (`lnodeUuid`) is compared as the same variable with or without it, in the template, in the project or in both. One repeating the uuid of another logical node is a difference, on either side, and is not hidden: the update lists the variables as added and target-only, and a default apply is refused with `SCL1010` (the two variables share their `varName`), so nothing is written. The variable has to be fixed in the template or in the project, then the update offers no change. The same variable repeating the same other logical node on both sides is the same variable. A variable repeating another logical node is also refused when it is instantiated.
- A report trimmed of the references a placement leaves out keeps one object per node: each group's primary and companions are the node of the report tree, which a consumer matches by its `sourceRef.id`, its `instanceRef.id` and its change. A primary outside the tree is pruned as a copy, the original left as it is.

## Identity integrity — `checkTemplateUuids`

`query.lifecycle.checkTemplateUuids()` is a generic, read-only check over the whole document. It
returns a `TemplateUuidWarning[]`, each a **definitive** SCL identity-integrity violation (not a
heuristic) that a consumer can surface as a warning. Template lineage matching relies on these
invariants holding, so a project that breaks them (e.g. an authoring tool that stamps one
placeholder `templateUuid` across many elements) can be flagged before it is merged.

```ts
type TemplateUuidWarningCode =
	| 'cross-type-template-uuid' // one templateUuid borne by elements of ≥2 element types
	| 'duplicate-instance-uuid' // one uuid used by ≥2 elements (instance uuids must be unique)
	| 'template-uuid-type-mismatch' // a templateUuid resolves in-file to an element of another type

type TemplateUuidWarning = {
	code: TemplateUuidWarningCode
	level: 'warning'
	value: string // the offending uuid / templateUuid
	tagNames: string[] // the distinct element types involved (the evidence)
	refs: AnyRefOrRecord[] // every element involved — for select/highlight
	count: number
	message: string
}
```

Legitimate same-type `templateUuid` sharing (multi-instance) and unique values are never reported.

The function forms are **one element type**: a `Function`, a `SubFunction`, an `EqFunction`, an `EqSubFunction`, a `FunctionTemplate` and a `SubFunctionTemplate` (the elements a `FunctionRef` may name, and the templates they are placed from) are compared as one, since one function written once may be placed as any of them and keeps its `templateUuid`. A value shared by a function and a subfunction, or naming one form from another, is no placeholder and is not reported. Any other element (a `LNode`, say) is outside the family: a value it shares with a function is still reported, and `tagNames` always lists the real tags involved.

Each warning's `message` describes one offending occurrence. To explain the violation **class** and
the engine's recovery, render `TEMPLATE_UUID_WARNING_INFO[warning.code]` — a per-code
`{ title, description, fallback }` map. It is the single source of truth for that copy, so a consumer
UI never re-authors (and drifts from) the explanation.

```ts
type TemplateUuidWarningInfo = {
  title: string; // short name for the violation class
  description: string; // what it is, in plain terms (why lineage can't be trusted)
  fallback: string; // what the engine does about it — a fact about the engine, not an instruction for a user
};

const TEMPLATE_UUID_WARNING_INFO: Record<
  TemplateUuidWarningCode,
  TemplateUuidWarningInfo
>;
```
