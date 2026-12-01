---
title: Instantiate
---

# Instantiate

Instantiate template content into a target document — the inverse direction of the [extract](./extract) operation. Each operation clones a template subtree together with its type closure and stamps instance lineage. The types written are the closure of the logical nodes placed: a logical node the operation does not place brings no type. The mechanism is [`transplant.deep`](./transplant), which imports the closure of the logical nodes it cloned.

Each operation takes `scenario` (`LifecycleScenario`, default `'instantiate'`), the identity it places with: `'instantiate'` (and `'template'`) places a **new instance** — a fresh `uuid` on every element, the template's as its `templateUuid`, the provenance of the file it came from, and a name collision numbered; `'fork'` places the **file's own elements** — their `uuid`s kept, no lineage stamped, no `FunctionSclRef` / `ApplicationSclRef` of their own; a name a sibling of the project already holds is numbered there too (an IED's is refused by default, see [ied](#ied)). An SSD placement records the file in the project's `Header` in every scenario. `'copy'` (the FSD and ASD operations, through the lifecycle `report` / `apply`) places a copy of a function or an application of the document itself, or of another document of the project, under the parent the consumer picked: a fresh `uuid` on every element, the lineage as copied, no provenance, every function an application composes copied with it — functions sitting on several levels landing by one row per level, each changeable —, the copied LNodes released from their IED (see [Update](./update#a-copy-inside-one-document-—-scenario-copy); from another document, its references classified against the target, see [Update](./update#a-copy-from-another-document-—-scenario-copy-another-sourcequery)). The update verbs place with their own scenario when the project holds no instance yet (see [Update](./update#scenario-—-instantiate-vs-template-vs-fork)).

## The root of a template file

`doc.query.lifecycle.sourceRoot.fsd()` / `.asd()` / `.ssd()` / `.ied()` read, from the template file, the element a verb takes as its `ref`. They only read, and they never throw on the shape of a file: the answer is data, so a pre-flight can show it before any report is asked for.

```ts
const root = await templateFile.query.lifecycle.sourceRoot.fsd()
if (root.kind === 'found') {
	await project.transaction(async (tx) => {
		await tx.lifecycle.instantiate.fsd({
			sourceQuery: templateFile.query,
			functionRef: root.ref,
			targetParent: { tagName: 'Bay', id: 'bay-1' },
		})
	})
}
```

| `kind`        | Meaning                                                                                                                                      |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `found`       | The one root: `ref` is the ref the verb takes.                                                                                               |
| `several`     | The file holds several: `candidates`, in document order, each `{ ref, name, linked }`; the consumer picks one and passes its `ref`.          |
| `none`        | The file holds no root.                                                                                                                      |
| `unsupported` | `fsd` only: the file holds an equipment function (`EqFunction`) and no function; `ref` is the first in document order. Not instantiable yet. |

What each verb finds:

- **`fsd`** — a `Function` at a level of the `TEMPLATE` scaffolding, or a `FunctionTemplate` in the `Private` of the document root. A subfunction is not a root. A file holding a function template and a function, or two functions, holds several. A `Function` plus an `EqFunction` resolves to the `Function`: the placeable roots are judged first, and an equipment function counts only when the file holds none.
- **`asd`** — an `Application`. A function alone is not an application: `none`.
- **`ssd`** — the first named level below the `TEMPLATE` scaffolding, as the SSD verbs resolve it: units joined by a reference (a terminal of one on a connectivity node of the other, an input fed by the other) are one element, found as the scaffolding holding them; a scaffolding with nothing named below it is found at its deepest `TEMPLATE` level; several unlinked units are `several`, each candidate listing the units linked to it in `linked` (`{ ref, name }`). `linked` is empty for `fsd`, `asd` and `ied`.
- **`ied`** — an `IED` of an ISD, ICD, IID or SCD file; two IEDs are `several`, in document order.

## fsd

Access via `tx.lifecycle.instantiate` inside a `doc.transaction()` callback.

`fsd({ sourceQuery, functionRef, targetParent, scenario? })` instantiates the content an FSD carries into a target document:

1. clone the function subtree and its content-addressed type closure under `targetParent` (via [`transplant.deep`](./transplant));
2. place the `FunctionCategory` classification that references the function: mapped onto the category the project already holds (see [Shared elements are mapped, not copied](#shared-elements-are-mapped-not-copied)), else cloned at its structural level in the target project — the target Substation/VoltageLevel/Bay structure is resolved from `targetParent` (which may be a `Bay`, `VoltageLevel`, or `Substation`). Only its references to the function and what it holds are placed: a reference to another function of the file is not (see [a satellite's scope](./update#two-kinds));
3. place the external cross-cutting [satellites](./update#satellites) (`Variable` / `BehaviorDescription`) that apply to any element in the function subtree: each instance gets its own, cloned at its own structural level and numbered when its name is taken there, applying to what the operation places only;
4. stamp instance lineage (via [`identity.writeIdentity`](./identity#writeidentity) in `stamp-template` mode) on every cloned element, so each records its FSD counterpart as its `templateUuid` while receiving a fresh `uuid`, and conserves the origin the FSD element carries as its `originUuid` (or takes the FSD element's own `templateUuid` as its origin) — a `fork` keeps the source `uuid`s and lineage instead;
5. validate the placed function against its parent context and auto-resolve a scoped-uniqueness [collision](./update#placement-collision-resolution) on its `name` (e.g. instantiating the same template twice under one Bay yields `Prot` then `Prot_1`).

```ts
await project.transaction(async (tx) => {
	await tx.lifecycle.instantiate.fsd({
		sourceQuery: fsd.query,
		functionRef: { tagName: 'Function', id: 'fn-1' },
		targetParent: { tagName: 'Bay', id: 'bay-1' },
	})
})
```

The clone's uuid references are repointed by [`reference.applyUuidRemap`](./reference#applyuuidremap) over the recipe's combined clone mappings — deep clone itself is purely structural. The function records the FSD it was placed from: the engine writes its `FunctionSclRef` → `SclFileReference` (the FSD's `Header` `uuid`, `version`, `revision`, and the file name), unless the function is placed as part of a larger template or by a fork. A consumer applies its own policy — naming conventions, application assignment — through the hooks it registers, not the operation.

Returns `{ functionRef, cloneMappings }` — the instantiated root (retagged to `SubFunction` when placed under a `(Sub)Function`) and `cloneMappings`: each source record and the copy made of it, for everything the operation cloned (the function subtree and the categories, variables and behaviour descriptions carried with it), so a caller can act on the placed function without re-querying by `templateUuid`.

## asd

`asd({ sourceQuery, applicationRef, targetParent, scenario?, sharedFunctions? })` instantiates the content an ASD carries — the **application layer** — into a target document:

1. clone the `Application` and its composed Functions, categories and satellites (`AllocationRole`, dataflow refs, …) with their type closure, under the structure resolved from `targetParent` (via the shared `layers/application` take-over, built on [`transplant.deep`](./transplant)), together with the external cross-cutting [satellites](./update#satellites) (`Variable` / `BehaviorDescription`) that apply to the Application, its content or a Function it composes, one of each per instance;
2. stamp instance lineage (via [`identity.writeIdentity`](./identity#writeidentity) in `stamp-template` mode) on every cloned element, so each records its ASD counterpart as its `templateUuid` while receiving a fresh `uuid`; an element whose schema carries an origin (the `Application`, its roles, categories, variables) conserves the one the ASD element carries as its `originUuid`, or takes the ASD element's own `templateUuid` as its origin — a `fork` keeps the source `uuid`s and lineage instead;
3. validate the placed `Application` and each composed Function against their parent context and auto-resolve a scoped-uniqueness [collision](./update#placement-collision-resolution) on their `name`, each at its own structural level.

### Functions applications share

By default (`sharedFunctions: 'clone'`) each placement of an application places the functions it composes, its own. With `sharedFunctions: 'merge'` (in `resolution` for `report` and `apply`), a composed function the level it lands on already holds with an identical template reference — its lineage is the composed function's uuid, or names a function of the file made from the same template element (`templateUuid`) — is stood on instead of placed: the application's `FunctionRef` names it, and a role already allocating it is not given it twice. One found is taken, and the report lists it as a mapping (`locked`: the option decided it); several are the consumer's to choose (a mapping without `mapping`, `needsDecisions`, `apply` refusing with `MAPPING_UNDECIDED` until `{ existing }` or `{ create: {} }` is passed); none, the function is placed. Only the level the function lands on is looked at, and only a function of the project carrying a lineage: two files made from one library function hold no trace of it in the project, their functions stay apart. Two functions the application composes stay two: a function one of them stands on is not free for the other. The option is read for an application placed on its own (`verb: 'asd'`); the applications an SSD unit holds are placed with the unit, their functions its own.

### Shared elements are mapped, not copied

An `AllocationRole` is an element the project holds once and several applications refer to. A role the ASD brings is **mapped** onto the project's role when the element of the project its own level lands on (the bay, voltage level or substation whose `Private` holds it) holds exactly one role of that name — a role is identified by where it sits: one of that name elsewhere in the project is not matched, only offered as a candidate the consumer may choose: it is not cloned, its references to the functions the placement places are added to the project role (each once: [the contribution](./update#contribute-—-a-first-placement-onto-a-shared-element)), and the application's `AllocationRoleRef` points at it. The project role keeps its own attributes and receives no `templateUuid` — it is not an instance of the template's role.

A level of the template the structure it is placed under has no level of the tag for lands on the nearest level above it that the structure has, where the placement writes what it holds. With no role of that name there (or its level created by the placement), the role is created like any cloned element, and a name already taken at its level is bumped to a free one. With several there, none is picked and none is created: the mapping is left undecided (`report.needsDecisions`), and `instantiate.asd` and `apply` refuse (`MAPPING_UNDECIDED`) until the consumer passes a choice in `resolution.mappings` — `{ existing }` or `{ create: {} }`.

A role the project holds because an earlier placement of the same template created it comes first: it is the one proposed, even when it was renamed since.

A `Variable` and a `BehaviorDescription` do not: they configure the instance placed, which gets its own — cloned, never mapped onto the project's element of its name, numbered when its name is taken where it lands — and a reference to them (`VariableRef`, `BehaviorDescriptionRef`) points at that instance's one.

A `FunctionCategory` follows the same rule, for a function, an application's composed functions and an SSD alike: mapped onto the category of that name where its own level lands, its classifications (`FunctionCatRef`) are added to it — inside the project's `SubCategory` of the same name when the source nests them — and an application's `FunctionCategoryRef` points at the project's category or sub-category.

On a first placement each is resolved once, before the placement writes anything: what the placement creates for one application or function is never what another one's role or category of the same name maps onto. A role made from the same template element by an earlier placement (it carries the element's uuid as `templateUuid`) is matched the same way, only where its level lands: a template element may be instantiated several times, so a bay typical placed twice gives each bay its own role. On an update, a role or category the template gained is written in the level its instance sits in, and found by name or lineage there only. `report` resolves the mapping the same way, so the review shows the role as a companion matched onto the project role, with only the contributed references added. It also lists the mapping, with every project role as a candidate, and the consumer may choose another one or a new role — see [Shared-element mappings](./update#shared-element-mappings).

```ts
await project.transaction(async (tx) => {
	await tx.lifecycle.instantiate.asd({
		sourceQuery: asd.query,
		applicationRef: { tagName: 'Application', id: 'app-1' },
		targetParent: { tagName: 'Bay', id: 'bay-1' },
	})
})
```

`asd` is the exact application-layer counterpart of [`extract.asd`](./extract#asd): both compose the same `layers/application` take-over, differing only in direction (extract breaks the root's link, instantiate stamps). The engine writes the `ApplicationSclRef` naming the ASD on the placed `Application` (the functions it composes keep the `FunctionSclRef` of the FSD each was placed from); a consumer applies its own policy (application assignment) through the hooks it registers.

Returns `{ applicationRef, composedFunctionRefs, cloneMappings }` — the instantiated `Application`, its composed root Functions, and `cloneMappings`: each source record and the copy made of it, for everything the operation cloned (a shared element mapped onto a project element is not cloned, so it has no entry).

## ssd

`ssd({ sourceQuery, scopeRef?, targetParent, scenario?, overrides?, keepNameTypesFrom?, ieds?, inputBindings?, collisions?, fileType? })` instantiates the process-section content an SSD carries — the **topology layer**, one level above `asd` — into a target project:

1. `cloneTopologyContent` (`layers/topology`) REPRODUCES the source structural skeleton (`Substation`/`VoltageLevel`/`Bay` + their own `BayType`, equipment, connectivity) by name under `targetParent`, via `ensureTopologyFrame`: an ancestor level the target already provides is reused, the rest — the scope root and everything below it — is created. Multiple voltage levels/bays in the scope are each reproduced at their own level (never collapsed together). It then consumes the application/function layers to place each `Application` (with its composed Functions) and each standalone `Function`, under its name-correct reproduced level, together with the external cross-cutting [satellites](./update#satellites) applying to the scope or to a function its applications compose, and those its levels hold, each in the element holding it;
2. write the identity of the scenario on every cloned element:
   - `scenario: 'instantiate'` (default) — bay-typical reuse: fresh `uuid` + `templateUuid` lineage, the origin the SSD element carries conserved as its `originUuid` (or its own `templateUuid` taken as the origin), then a scoped-uniqueness [collision](./update#placement-collision-resolution) auto-resolved on each placed root (`Application` / standalone `Function`) at its own structural level, so instantiating the same SSD twice yields a second, distinct set of instances;
   - `scenario: 'fork'` — project base: adopt the SSD's own `uuid`s as-is (no re-stamp; a name a sibling holds is still numbered) — turning an SSD into a project's starting content, or the first fork of a file;
3. record the instantiation **once**, at document level (`Header > SourceFiles`, via [`reference.writeProvenance`](./reference#writeprovenance)), with the type of file the template is (`fileType`: `'SSD'` by default; `apply` passes the one the report read, an SSD or an SCD) — not per element, since the whole scope came from one source file; a file version the `Header` already lists is not listed again.

The scope is the element `scopeRef` names: a named `Substation`, `VoltageLevel` or `Bay` is placed as it is (one bay of a template holding several independent ones). The `TEMPLATE` scaffolding — named, or the file's substations when `scopeRef` is absent — is walked down the `Substation → VoltageLevel → Bay` chain to the first level holding a named element; a scaffolding with nothing named below it is its deepest level. Units of that level joined by a reference (a terminal of one on a connectivity node of the other, an input of one fed by the other) are one element to instantiate: naming one, or their scaffolding when they are all it holds, places them together in one placement — rooted at the `TEMPLATE` scaffolding, which lands on the project's level of its kind, each level where its mapping says — so a reference from one to the other names the element placed from the other. Several elements at that level and none chosen is refused with `SSD_SCOPE_AMBIGUOUS` (`SCL2003`), `meta.candidates` listing one per element (`{ tagName, id, name, linked }`); the units the chosen element does not hold are left out. A level holding several elements named `TEMPLATE` (names are unique among siblings: such a file is not valid) is refused with `SSD_TEMPLATE_NOT_UNIQUE` (`SCL2009`), `meta` naming the element holding them and each of them, before anything is written. A terminal or neutral point of the placed content written by path only, with no uuid — its path names a node the template does not hold, a bay of another template — is not written, on a first placement and on an update alike, whether it belongs to a level's equipment or to the equipment of a function placed with it; a reference by uuid to an element the placement leaves out is not written either, wherever it is met: in the placed frame, in a role (an allocation of a function another application holds), a category (a classification of a function not placed), a variable or a behaviour description (an application to an element not placed), on a first placement and on an update. The report lists each in `warnings`: `{ code: 'reference-not-placed', reference, attribute, path? }` (the template's reference element, the attribute naming its target, the path written). A terminal on the predefined `grounded` node, which no file declares, names the grounded node of its bay as placed, with that bay's level names.

**The source file.** Through the lifecycle `report` / `apply` (`verb: 'ssd'`), a substation template is read from an SSD or an SCD (`SSD_TEMPLATE_FILE_TYPES`): `.ssd`, `.scd`, `.xml` or no extension (an SCD). Another extension is refused with `OPTION_NOT_AVAILABLE` (`meta: { option: 'sourceExtension', value }`); the report records the type in `report.target.fileType`.

**The IEDs the template carries.** On a first placement, the report lists the IEDs of the file the LNodes the placement adds are bound to (as [`boundIeds`](./index#lifecycleboundieds) reads them; an LNode of a level above the scope, or one the placement leaves out, does not count): one `ReportInstance` per IED, after the frame and the primaries, with no `rootRef`, as the report of an IED lists its first placement — every element of the IED added, what its access points' connections add to the project's `Communication` as companions of the IED's group — on the fast track. A carried IED whose name the project holds is numbered by default (`collisions: 'number'`); with `collisions: 'refuse'` on the target its group waits for a name as an IED placed alone does (`requiresDecision: 'name-taken'`, or `'name-template'` for `TEMPLATE`, `needsName` proposing the name numbering would write) and the report needs decisions. An LNode such an IED implements, by any tie `boundIeds` reports (the logical node its `lnUuid` names, the one its data's mapped uuid names, or its name path), depends on the IED's group; one only specified on it (its specified naming) waits for nothing. An update lists none. A fork of a scope whose own LNodes are bound to IEDs (an LNode of a level above the scope, or of a unit left out, not counted) is refused with `OPTION_NOT_AVAILABLE` (`meta: { option: 'scenario', value: 'fork' }`), the detail naming them.

**Inputs from IEDs the placement does not carry.** An input (`ExtRef`) of a carried IED naming by its `iedName` an IED the placement does not carry (one the file holds for another unit included) keeps its names: it is an expected signal, bound at engineering. When its names name an element of the project (as the commit resolves a reference created by names), the IED's instance lists it in `inputProposals` (`{ input, candidates }`: the template's `ExtRef`, the project's elements), undecided; an input naming nothing in the project is not listed. The consumer chooses with `resolution.inputProposals`: `'none'` (default), `'all'`, or a map from the input's record id to the element chosen. A map naming an input the report does not propose, or an element it does not offer for it, is refused with `INPUT_PROPOSAL_NOT_OFFERED`. The apply binds what the consumer chose: the input keeps its names and takes the uuid of each element chosen for it. Any other input from an IED the placement does not carry is written by its names only, every uuid the template gave it cleared (the element it named is not placed with it, whatever the template holds); the commit never binds such an input on its own.

**Placing the carried IEDs.** `ssd` places the IEDs `ieds` names with the scope (through `apply`: the IEDs of the report's carried groups the decisions accept, in the template's order; called directly: every IED the scope's own LNodes are bound to or specified on), under the identity of the placement carrying them — a fork places none —, with no file-type gate and no specification of their own:

1. each IED is cloned whole under the project's root; its access points' connections are poured into the project's `Communication` one IED at a time, as [`ied`](#ied) pours them, so two carried IEDs on one subnetwork the project lacks give one `SubNetwork` holding both `ConnectedAP`s; then one type closure for every logical node of the carried IEDs;
2. the scope and the IEDs take their identity in one pass: an `LNode` bound to a carried IED's logical node (`lnUuid`) names its copy, a `ConnectedAP` its copy's access point;
3. before anything is written, each IED, in the template's order, claims the name its copy is written under, where the project's IEDs and the other carried IEDs sit (`collisions: 'number'` by default, the consumer's chosen name first; `'refuse'` refuses a taken name with `IED_NAME_TAKEN`, the other carried IEDs' names counted, before anything is written) and records the template in its `IEDSourceFiles` with the template's `fileType`; the copy is cloned under that name, never renamed after, so nothing of the project follows a name the copy never had. The names a report proposes are claimed the same way, so `S1` and `S1_1` carried into a project holding `S1` give `S1_2` and `S1_1`, proposed and written;
4. what the placement cloned naming a carried IED by its name follows the name its copy took, read from the template: a tuple reference with no uuid (an input, an `IEDName`, a `ClientLN`, an `LNode`), an `LNodeSpecNaming@sIedName` naming it (the specification IED it names is the copy), and an object reference value of a carried IED naming one of its logical devices by the IED's name (`objectReferenceValueUpdates`, valImport true, `ObjRef` only). A reference by uuid follows at the commit. Nothing of the project moves.

A carried IED accepted while the consumer leaves the scope out is placed alone. A carried IED the consumer skips is not placed. An LNode bound to it depends on its group, so skipping it while placing that LNode is refused with `DECISION_DEPENDENCY_SKIPPED`; an `LNodeSpecNaming` only naming it keeps its `sIedName`: it is a trace of the specification, kept as specified (unlike a [copy](./update#a-copy-inside-one-document-—-scenario-copy), whose released LNode must not claim the original's IED).

```ts
await project.transaction(async (tx) => {
	await tx.lifecycle.instantiate.ssd({
		sourceQuery: ssd.query,
		targetParent: { tagName: 'Bay', id: 'bay-1' },
	})
})
```

Returns `{ scopeRef, cloneMappings, ieds }` — the SSD-side scope root that was instantiated, `cloneMappings`: each source record and the copy made of it, for everything the operation cloned (the reproduced frame, the placed fn/app content, the cross-cutting satellites carried with them, the carried IEDs and their connections), and `ieds`: the carried IEDs as placed. `apply` lists them in `instances.ieds` (`verb: 'ssd'`).

## ied

`ied({ sourceQuery, iedRef, anchor, fileType, scenario?, overrides?, collisions?, keepNameTypesFrom?, decisionMappings?, leftOut? })` places the IED of a source file — the IED of a template ISD (named `SPECIFICATION`) or of an ICD as a new IED, the IED of an ISD instance file or of an IID as a `fork` keeping its identity — in a project, under the project's `SCL` root (`anchor`), with the specification the file carries beside it:

1. clone the IED with its type closure ([`transplant.deep`](./transplant#deep)): the data types its logical nodes use are added to the project's `DataTypeTemplates`, a type the project holds with the same content is used under the project's id, a type whose id the project uses for other content is added under another id;
2. write the identity of the scenario: `instantiate` and `template` give every element a uuid of its own and the source's as its `templateUuid`, the IED's own uuid references (a data set's `FCDA` naming a logical node of it) repointed onto the placed elements; `fork` keeps the file's uuids, an element the file gives none getting one of its own;
3. name the IED where another IED of the project holds its name, by `collisions`: `number` (the default of `instantiate` and `template`) numbers it (`SPECIFICATION_1`, `TEMPLATE_1`; a name the consumer edited in the review is written first), as the other verbs do, the consumer naming the IED in its own step ([`afterApply`](./update#apply-result)); `refuse` (the default of a `fork`, whose IED keeps the file's identity, its name included) refuses a taken name with `IED_NAME_TAKEN` (`meta: { name }`), the name the consumer chose in `overrides` included, and the type name `TEMPLATE` with `IED_NAME_INVALID` (`meta: { name, issue: 'template' }`), before anything is written; a name the consumer chose that is no IED name (empty, the reserved `None`, a pattern of the IED name type broken) is refused with `IED_NAME_INVALID` whatever `collisions`. The name is claimed before anything is written and the IED is cloned under it, its connections naming it: a project value or input naming the source's name by its names only does not follow it, and the IED's own object reference values naming its devices by its name follow it;
4. place its access points' `ConnectedAP`s under the project's `Communication`, by [the contribution](./update#contribute-—-a-first-placement-onto-a-shared-element): each lands under the project's `SubNetwork` carrying its subnetwork's uuid as `templateUuid`, else of its name, or under that subnetwork added whole; a `SubNetwork` the project holds keeps its own attributes and settings (`BitRate`, `Text`, `Private`): the IED adds its `ConnectedAP`s only, whatever the file holds there; a project with no `Communication` takes the source's. What the source holds for other IEDs is not written, and each `ConnectedAP` names the IED as placed (numbered, then named by the consumer);
5. record the source file in the IED's `IEDSourceFiles` (`fileType` given, as the report reads it from the source's extension), after what the source IED listed ([`reference.writeProvenance`](./reference#writeprovenance)): when the scenario places a new IED, for an ISD instance placed as a fork, and for a device file (an ICD, an IID) whatever the scenario (a template ISD placed as a fork records none); nothing is recorded at the project's `Header`. A file of an edition before 2007 C 5 (a root stating no version included) holds no file uuid of its own (its Header's is the one the import gave it): its reference carries no `fileUuid`, and is matched by its file name (two such files of one name, version and revision read as one);
6. an IED placed from a device file (an ICD, an IID) of a previous edition (before 2007 C 5; a root stating no version is a 2003 file) that states no original edition takes the edition of the file it came from: `originalSclVersion`, `originalSclRevision`, `originalSclRelease` from the file's `SCL` root (a 2003 file: the version only); one that states it keeps it.

**The specification beside the IED.** The substation section an ISD carries (its levels, the functions and their `LNode`s, what travels with them) is placed with the IED as [`ssd`](#ssd) places a substation scope: each level where the consumer maps it (`decisionMappings`), else on the project's level of its kind when the project holds one only, the unit level created under a free name (a `TEMPLATE` bay is named `Bay`); a level the project holds several of and `decisionMappings` maps to none is refused with `MAPPING_UNDECIDED` (`meta.operation: 'instantiate (ied)'`), nothing written; what the consumer left out (`leftOut`) is not placed. The IED and its specification take their identity in one pass, so each `LNode` names the logical node of the IED placed with it (`lnUuid`); the commit writes its names and specifies it on that IED (`LNodeSpecNaming`, the placed or numbered name). An ISD with no substation section places the IED alone; the process part of another file (an ICD's `Substation`, `Process` or `Line`) is never placed, and the report says so: warning `process-section-not-placed` (`{ fileType, lnodes }`, the number of its LNodes).

**An ISD instance file** (its IED named for the project it comes from) is placed as `scenario: 'fork'` only: every element keeps the uuid and the lineage the file gives it. Into a project it is a first placement only (another version of an open ISD updates it instead, see [the update](./update#an-ied-—-verb-ied)): a fork finding in the project, under any tag, a uuid of its IED or of its specification (a level, an equipment, a function, an `LNode`) is refused with `OPTION_NOT_AVAILABLE` (`meta: { option: 'scenario', value: 'fork', held: { tagName, path } }` (`held`: the project's element holding the uuid)) before anything is written: that is an update of what the project holds. A name another IED of the project holds is refused by default (`collisions: 'refuse'`); with `collisions: 'number'` it is numbered, never taken over. Placed as a new instance (`instantiate`, `template`) it is refused (`meta: { option: 'source', value: 'isd-instance' }`).

**An IID** (a device configured in its IED tool, or exported from another project) is placed the same way, as `scenario: 'fork'` only, keeping its identity; `scenarioOf.ied` answers `fork` for it. Placed as a new instance it is refused (`meta: { option: 'source', value: 'iid' }`). What the fork places with its IED is its connections only (`ConnectedAP`s with their addresses, `GSE`, `SMV`, `PhysConn`), so the uuid check reads the IED and its connections: a project holding a uuid of the file's process part or of another IED of the file is no refusal. The uuid is checked before the name: an IID whose IED the project holds by uuid is refused whatever its name, the consumer offering an update instead. Then:

- **references to other IEDs.** An input (`ExtRef`) or output (`ExtCtrl`) bound to an IED the project holds is written as the file holds it, warning `input-bound-outside`. One bound to an IED the project does not hold loses its source: an input with no internal address (`intAddr`) is not written (`input-removed`), its `Inputs` with it once empty; an input with one keeps `intAddr`, `pXxx`, `desc` and `uuid` and loses its source names, control block, service type and their uuids (`input-unbound`, and `input-incomplete` with `missing` when it lacks `desc` or `pDO`); an output keeps everything but its binding (`input-unbound`). A binding carrying a uuid is judged by it: an input naming by its names an IED of the project but by its uuids nothing the project holds (an IED of the same name in another project) is bound to an IED the project does not hold. A receiver (`IEDName`) or report client (`ClientLN`) naming an IED the project does not hold is not written (`ied-reference-left-out`); an `Association`, a `KDC` (`ied-reference-dangling`) or a supervision (`supervision-source-absent`) naming one is kept. A binding kept to an IED the project holds is not added to that IED's receiver lists;
- **ownership.** The project takes the IED as its own: a `fix` or `dataflow` engineering right (`engRight`) is not written (the project holds the full right, the default) and an `owner` other than the project's `Header` `id` is not written (the project owns it, the default), warning `ied-ownership-taken` (`{ ied, engRight?, owner? }`). A `full` right and the project's own `owner` are kept.

The report of an IID's first placement lists it as the apply writes it: no node for what the cut leaves out, the cut and the ownership in `report.warnings`.

`tx.lifecycle.apply` of an IED's report calls it for a first placement (see [An IED](./update#an-ied-—-verb-ied)). With `collisions: 'refuse'` and a taken name, the report's IED group waits for a name: `requiresDecision: 'name-taken'`, `needsName: { taken, proposal }` (`proposal`: the name numbering would write, so every consumer offers the same), and `report.needsDecisions` is true; the apply places the IED under the name the decision gives (`{ action: 'accept', values: { name } }`), refusing a taken one with `IED_NAME_TAKEN`.

```ts
await project.transaction(async (tx) => {
	await tx.lifecycle.instantiate.ied({
		sourceQuery: isd.query,
		iedRef: { tagName: 'IED', id: 'ied-1' },
		anchor: { tagName: 'SCL', id: 'project-root' },
		fileType: 'ISD',
	})
})
```

Returns `{ iedRef, cloneMappings }` — the placed IED and each source record with the copy made of it.
