---
description: Extract extension for @dialecte/scl v2019C1 - FSD/ASD/SSD template extractors, the ISD export of an IED and the TEMPLATE-structure helper.
---

# Extract

The `extract` verb copies an element _out_ of one document and _into_ another, together with its closures. It builds on the [`transplant`](./transplant) engine (`tx.lifecycle.transplant.deep`) and the shared `layers/` take-over, adding three named extractors (`fsd`, `asd`, `ssd`) that produce template FSD/ASD/SSD documents, and [`ied`](#ied), which exports a specification IED into an ISD. It also exposes the `ensureSubstationTemplateStructure` helper `fsd`/`asd` use to seed their scaffold — `ssd` reproduces its own frame instead (see [below](#ssd)).

```ts
// named extractors (compose the transplant engine + layers with extract policy)
tx.lifecycle.extract.fsd(...)
tx.lifecycle.extract.asd(...)
tx.lifecycle.extract.ssd(...)
// ISD export of a specification IED
tx.lifecycle.extract.ied(...)
// helper
tx.lifecycle.extract.ensureSubstationTemplateStructure()
```

The file a template extract writes holds its root where [`query.lifecycle.sourceRoot.<verb>()`](./instantiate#the-root-of-a-template-file) reads it: the function, application or unit a later instantiate takes as its `ref`.

## Transaction methods

Access via `tx.lifecycle.extract` inside a `doc.transaction()` callback. The extractors read from `sourceQuery` and write into the current `tx`; the enclosing transaction commits or rolls back their writes together.

### `fsd`

Extracts a `Function`/`SubFunction` into a new FSD template document.

```ts
tx.lifecycle.extract.fsd(params: {
  sourceQuery: Scl.Query
  functionRef: Scl.Ref<'Function'> | Scl.Ref<'SubFunction'>
  tool: string
  who: string
  nameStructure?: string
  as?: 'new' | 'revision'           // default 'new' — see Options
  templateLink?: 'keep' | 'break'   // default 'keep' — see Options
  sections?: FunctionSections       // every section kept by default — see Options
  placement?: 'source-level' | 'substation' | 'function-template' // default 'source-level' — see below
}): Promise<void>
```

Steps:

1. Write the FSD history header (`fileType: 'FSD'`, via [`history.startFile`](./history#startfile)).
2. With `placement: 'function-template'`, refuse what a function template cannot hold (below): the transaction is refused, nothing is written.
3. Place the function (`placement`):
   - `'source-level'` (default): at the level it sits at in the source — a bay function below the `TEMPLATE` bay, a voltage-level function below the `TEMPLATE` voltage level, a substation function below the `TEMPLATE` substation (a subfunction at the level of the function holding it). The level an FSD's function sits at is the highest level it may be placed at; the `TEMPLATE` substation, voltage level and bay are written whatever the level (a substation holds a voltage level, a voltage level a bay). A function in a line or a process is refused with `OPTION_NOT_AVAILABLE` (`meta: { option: 'placement', value: 'source-level' }`): an FSD holding it at such a level is not written yet; extract it below the `TEMPLATE` substation or as a function template.
   - `'substation'`: below the `TEMPLATE` substation, whatever its level.
   - `'function-template'`: as a `FunctionTemplate` (its subfunctions as `SubFunctionTemplate`) in the document root's `eIEC61850-6-100` `Private`, with no level: a template that may be placed at every level. The dialecte writes in a function template its logical nodes (with what they specify), its subfunction templates and its equipment, and no `Private` yet: a function holding anything else at its own or a subfunction's level (labels, process resources, power system relations, behaviour descriptions, variables, a subfunction's `FunctionSclRef`, a vendor `Private`), or classified in a category (a category has no level to sit at), is refused with `FUNCTION_TEMPLATE_CANNOT_HOLD` (`SCL2004`, `meta: { tags }`), nothing written: leave those sections out, or place it at a level. The function's own `FunctionSclRef` is refused while its template link is kept; with `templateLink: 'break'` it goes with the link.
4. Clone the function via `cloneFunction` (layers/function) — promote `SubFunction`→`Function`, leave out the sections the caller leaves out, import the type closure of the logical nodes it clones: a section left out (equipment holding logical nodes) brings no type.
5. Clone the referenced `FunctionCategory` trees at their structural level (unless `sections.categories` is `false`).
6. Write the identity ([`identity.writeIdentity`](./identity#writeidentity) in `strip` mode): by default the function and what it holds keep their lineage and the files they record. With `templateLink: 'break'` the function and what came with its instance lose their template link, and the function its own `FunctionSclRef`; a subfunction placed from another FSD keeps its lineage and its `FunctionSclRef`, with what it holds. The categories keep their lineage. The cloned uuid references are repointed.
7. Run post-extraction clean-up (orphan UUID refs, reset LNode bindings to `None`, prune empty containers).

```ts
await targetDoc.transaction(async (tx) => {
	await tx.lifecycle.extract.fsd({
		sourceQuery: sourceDoc.query,
		functionRef: { tagName: 'Function', id: 'func-1' },
		tool: 'Tool name',
		who: 'user@example.com',
	})
})
```

### `asd`

Extracts an `Application` and its content into a new ASD template document.

```ts
tx.lifecycle.extract.asd(params: {
  sourceQuery: Scl.Query
  applicationRef: Scl.Ref<'Application'>
  tool: string
  who: string
  nameStructure?: string
  as?: 'new' | 'revision'
  templateLink?: 'keep' | 'break'
  sections?: { equipment?: boolean } // the equipment the functions hold, kept by default
}): Promise<void>
```

Steps:

1. Ensure the TEMPLATE substation structure.
2. Write the ASD history header (`fileType: 'ASD'`), the file named after the application (`ASD_<name>`).
3. Clone the Application's functions (via `deep`, with the equipment they hold unless `sections.equipment` is `false`) and their categories into the structure.
4. Clone the remaining referenced satellites, placing each by mirroring its source hierarchy — a satellite owned by a function lands back under that function's clone — and cloning each target exactly once (satellites already brought in with a function are reused, not duplicated); then the external cross-cutting satellites (`Variable` / `BehaviorDescription`) that apply to the Application or to a Function it composes, from outside both, at their own structural level, with what the roles of the Application refer to, each applying to what the file holds or to the TEMPLATE level the level above the Application lands on, one whose name a sibling carries numbered; each moved to another kind of element, or numbered, is told in the returned `warnings` (`satellite-moved`, `satellite-renamed`), and a variable a role refers to that applies to nothing the file holds is not placed, nor the reference to it, and told (`satellite-not-placed`).
5. Write the identity: by default the `Application` and what it composes keep their lineage and the files they record. With `templateLink: 'break'` the application loses its template link (`templateUuid` and `originUuid`) and its own `ApplicationSclRef`, and so does what came with its instance — what it holds, and a function it composes that records no file of its own; a function placed from its FSD keeps its lineage and `FunctionSclRef`. What applies to them from outside loses it too, and so does what its roles refer to; what applies only to a function placed from its FSD, or what such a function holds, keeps it. The application's own function roles came with it; the allocation roles and the categories it refers to are shared and keep their lineage. The cloned uuid references are repointed.
6. Run post-extraction clean-up.

### `ssd`

Extracts a `Substation`, `VoltageLevel` or `Bay` and its content into a new SSD template document. A voltage level or a bay is the template's unit: the element another project instantiates from it. A substation is the template's top element, named `TEMPLATE`: each of its voltage levels is a unit (a project instantiating the file gets them all placed together, or names one of them to place that voltage level alone). What the substation holds outside its voltage levels (its own functions, power transformers, equipment) is written with the `TEMPLATE` substation and is part of no unit: an instantiation brings it only when an application of the unit composes it.

```ts
tx.lifecycle.extract.ssd(params: {
  sourceQuery: Scl.Query
  scopeRef: Scl.Ref<'Substation'> | Scl.Ref<'VoltageLevel'> | Scl.Ref<'Bay'>
  tool: string
  who: string
  nameStructure?: string
  as?: 'new' | 'revision'
  templateLink?: 'keep' | 'break'
  ieds?: IedSelection               // default ALL_BOUND_IEDS
  fileType?: 'SSD' | 'SCD' | 'by-content' // default 'SSD'
  addresses?: 'drop' | 'keep'       // default: kept in an SCD, dropped from an SSD
}): Promise<{ warnings: ExtractWarning[]; fileType: 'SSD' | 'SCD' }>

type IedSelection =
  | { specification: 'carry' | 'leave-out'; implemented: 'carry' | 'leave-out'; shared: 'carry' | 'leave-out' }
  | readonly Scl.Ref<'IED'>[]
```

The IEDs the scope's LNodes are tied to ([`boundIeds`](./index#lifecycleboundieds): the IED implementing an LNode, the one its specified naming names) can ride with it, with their communication. Which ones is `ieds`: a rule, carrying an IED when its kind's choice is `carry` and it is fully assigned to the scope or `shared` is `carry`, or exactly the IEDs listed. The default, `ALL_BOUND_IEDS`, carries every one of them, so every LNode keeps its binding. `TEMPLATE_IED_SELECTION` carries the specification IEDs the scope alone uses and leaves out a real IED and one also serving LNodes elsewhere (a station HMI, a gateway). `fileType` is the file written; `'by-content'` writes an SCD when a real IED is carried, else an SSD. Both presets are exported.

Steps:

1. Choose the IEDs and refuse, before anything is written, a list naming an IED tied to no LNode of the scope (`EXTRACT_IED_NOT_BOUND`, `SCL2017`). Each IED tied to the scope and not carried is told (`ied-not-carried`, with its kind and assignment). Write the history header (`fileType` as resolved, `SSD_<scope>` or `SCD_<scope>`).
2. Write the IEDs carried (first: what the frame and the functions write names their logical nodes), each whole with the data types it uses, its source files, its minimum SCD files and its lineage (`templateUuid`): a real IED stays a real one in the file. Between them, every reference is kept. An input or output naming an IED not carried keeps its signal names and loses their uuids and, for an input, the control block it names: the form of a signal expected from outside (`external-input`, an output listed under the same code); one naming it by uuid only has no names to keep and is reduced as a CID's is (`input-unbound`, or `input-removed` for an input without an internal address or an output holding nothing else); a supervision of a control block the file does not hold is kept and told (`supervision-source-absent`); a receiver or report client naming such an IED is left out (`ied-reference-left-out`); an association or key distribution entry is kept and told (`ied-reference-dangling`). Write their `Communication`: one subnetwork per source subnetwork holding a connection of a carried IED, with those connections only. An SSD leaves the `Address` of each connection and of its `GSE` and `SMV` out by default, and tells it (`address-not-carried`): its connections describe the topology only, and a template placed twice would otherwise hold each address twice. An SCD keeps them by default, as a complete SCD needs them; `addresses: 'drop'` on an SCD leaves them out and tells it is not complete (`scd-incomplete`).
3. Gather the scope's content via `cloneTopologyContent` (layers/topology): it REPRODUCES the source's own structural frame above and at the scope — only the levels the scope actually has (`Substation`/`VoltageLevel`/`Bay`, each with its own `BayType`, equipment and connectivity, including `ConnectivityNode` so the single-line diagram stays connected, and the data types of the LNodes they hold) — then consumes the application/function layers for the Applications and the Functions they compose — a Function several Applications compose is placed once, each referring to it —, plus any standalone Functions, each with its type closure. Several voltage levels/bays in the scope each get their own reproduced level, never collapsed together. The cross-cutting satellites (`Variable` / `BehaviorDescription`) a level of the scope holds are placed in the copy of the element holding them, those applying to the scope, or to a function its applications compose, from outside it, and those the roles of its applications refer to, at their own structural level, each applying to what the file holds; one placed at a structural level whose name a sibling carries is numbered. Each satellite written elsewhere than in the copy of the element holding it, or numbered, is told in the returned `warnings` (`satellite-moved`, `satellite-renamed`); a variable a role refers to that applies to nothing the file holds is not placed, nor the reference to it, and told (`satellite-not-placed`).
4. TEMPLATE-name the scaffolding: the reproduced levels above the units — above a voltage level or a bay, and a substation itself. The units keep their source names: they are the elements instantiated.
5. Write the identity: the `TEMPLATE` levels lose their template link; the units and what they hold keep theirs by default. With `templateLink: 'break'` the element extracted and what came with its instance lose it — what it holds, and the functions its applications compose wherever they sit, unless an element records a file of its own; an application or a function placed from its file keeps its lineage and its `ApplicationSclRef` / `FunctionSclRef`. What applies to what came with the instance from outside it loses its link too, and so does what the roles of its applications refer to (a variable, a behaviour description), but what an application placed from its file refers to or a function placed from its file holds. Repoint cloned UUID references and run post-extraction clean-up: an LNode bound to a carried IED (in a function, under a level or an equipment) keeps its binding, its data and the inputs and outputs its specified ones are implemented by, now naming the copy; one bound to an IED not carried is released (`iedName="None"`, no `lnUuid`) and its specified inputs and outputs lose their implementation.

Returns the file type written and the warnings gathered while extracting (`ExtractWarning`, a `code` and its data, for the caller to word) — `extract.asd` too, with the satellite codes: what the IEDs carried leave out, and the satellites moved, numbered or not placed (see the steps):

```ts
{ code: 'ied-not-carried', ied: Ref<'IED'>, name: string, kind: 'specification' | 'implemented', assignment: 'full' | 'shared' }
{ code: 'external-input', source: Ref<'ExtRef' | 'ExtCtrl'>, iedName?: string }
{ code: 'ied-reference-left-out', source: Ref<'IEDName' | 'ClientLN'>, iedName: string }
{ code: 'ied-reference-dangling', source: Ref<'Association' | 'KDC'>, iedName: string }
{ code: 'supervision-source-absent', source: Ref<'LN'>, reference: string }
{ code: 'input-unbound', source: Ref<'ExtRef' | 'ExtCtrl'>, attributes: string[] }
{ code: 'input-removed', source: Ref<'ExtRef' | 'ExtCtrl'> }
{ code: 'address-not-carried', source: Ref<'ConnectedAP' | 'GSE' | 'SMV'> }
{ code: 'scd-incomplete' }
{ code: 'satellite-moved', element: Ref, from: string, to: string }
{ code: 'satellite-renamed', element: Ref, name: string, as: string }
{ code: 'satellite-not-placed', source: Ref }
```

### `ied`

Extracts one `IED` into a new document, by the type of the file (`fileType`): a specification IED into an ISD (the IED with the data types it uses, its connections, and the part of the specification it implements), or a real IED into a CID ([below](#cid-of-a-real-ied)), an IID ([below](#iid-of-a-real-ied)) or a process ICD ([below](#process-icd-of-a-real-ied)). Which types an IED can be exported as, and why not: [`exportOptions`](#exportoptions).

```ts
tx.lifecycle.extract.ied(params: {
  sourceQuery: Scl.Query
  provenanceQuery?: Scl.Query        // the document an instance records as its source; default sourceQuery
  iedRef: Scl.Ref<'IED'>
  fileType: 'ISD'
  kind: 'instance' | 'template'     // required, no default
  inputs: 'none' | 'later-binding'  // required, no default
  issuer: string                    // the IED's manufacturer in the file
  tool: string
  who: string
  nameStructure?: string
  as?: 'new' | 'revision'           // default 'new'; 'revision' is refused — see Options
  internalService?: boolean         // default false
  labels?: boolean                  // default true
  applications?: boolean            // default true
  allocationRoles?: boolean         // default true
  powerSystemRelations?: boolean    // default true
}): Promise<{ warnings: ExtractWarning[]; fileName: string; senders: CidSenderAdded[] }>
```

Steps:

1. Refuse before anything is written: an omitted or unknown `kind` or `inputs`, or `as: 'revision'` (`OPTION_NOT_AVAILABLE`); a source (the `provenanceQuery` document when given) registered with an extension other than `.ssd`, `.scd`, `.xml` or none (`OPTION_NOT_AVAILABLE`, `meta: { option: 'sourceExtension', value }`); an IED of a real device (`IED_NOT_SPECIFICATION`, `SCL2005`); a target already holding an `IED`, a `Substation`, a `Line` or a `Process` (`EXTRACTION_TARGET_NOT_EMPTY`, `SCL2006`).
2. Write the ISD history header (`fileType: 'ISD'`, via [`history.startFile`](./history#startfile)) and record the source in the `Header` and the IED's source files ([`reference.writeProvenance`](./reference#writeprovenance)): its file name with its extension, its version and revision, and its type, `SSD` for a `.ssd` file and `SCD` for any other, whatever its `Header` says. With `provenanceQuery`, that is the document it names, not the one the IED is read from: an IED built in a staging document records the project it was staged from. A template records none; the extension of that document is still checked.
3. Write the IED under its name and uuids, `issuer` as its `manufacturer`, with its logical nodes, data sets, control blocks, values and vendor content, and the data types its logical nodes use; the file holds no `MinRequestedSCDFiles`:
   - supervision logical nodes (`LGOS`, `LSVS`) are left out, and so is a `SupSubscription` declaring a `maxGo` or `maxSv` above `0`; each is told (`supervision-left-out`). The data set members naming them go, and a data set left with none; each report, GOOSE or sampled-value control block whose data set changed gets `confRev` raised by `10000` once (as `xs:unsignedInt` holds it: a GOOSE or sampled-value control block stating no `confRev` (optional there) has nothing to raise and gets no warning, while a report control block stating none (required there) is left as it is and told `conf-rev-not-raised` with `refusal: 'invalid'` and an empty `value`, as is a stated value that is no unsigned 32-bit number, or that 10000 takes past `4294967295`, is left as the source holds it in the copy and told, `conf-rev-not-raised` with `reference`, `value` and `refusal`, `invalid` or `overflow`; the extraction goes on), a log control block `logEna="false"`;
   - an `IEDName`, `ClientLN`, `Association` or `KDC` naming another IED is left out and told (`ied-reference-left-out`);
   - `inputs: 'none'` leaves every `Inputs` out. `inputs: 'later-binding'` writes every `ExtRef` in later-binding form: `desc`, `intAddr`, `pLN`, `pDO`, `pDA` and `pServT`, and `serviceType` equal to `pServT`, nothing of the source it was bound to. An expected value it lacks is taken from that source (`pLN` from `lnClass`, `pDO` from `doName`, `pDA` from `daName`, `pServT` from `serviceType`). An input still lacking `desc`, `intAddr`, `pDO` or a service is written as it is and told (`input-incomplete`). The IED is then no receiver or client of its own control blocks; its control blocks and data sets stay.
   - Content of another namespace is written as it is, even under the name of an SCL element.
4. Write the `Communication` holding the connections of the IED's access points, with only those connections and their subnetworks.
5. Write the process part: the LNodes the IED implements in their `Substation`, `Line` or `Process` frame, with the levels, equipment and functions above them, names and identifiers as in the source. A function holding none of them is left out; an equipment written keeps its parts and the connectivity nodes it connects to. Each LNode gets its own naming as its `LNodeSpecNaming`, and data specifications lose their mapping. Around them:
   - an LNode implemented by a logical node step 3 leaves out is left out (`process-lnode-left-out`);
   - a behaviour description goes only when all its LNodes do, else it is left out (`behavior-description-left-out`); variables and process resources go when they belong to the LNodes written;
   - an input or output specification naming what the file does not hold keeps its expected data without that link (`process-reference-cut`);
   - with `internalService: true`, a specified flow between two LNodes of the IED is written with `service="Internal"` and no link to its input, except a `Wired` one; the source keeps its service.

Returns the name the file is suggested to be saved as (`fileName`: the `Header` file name with `.isd`, `ISD_<IED>.isd` or `ISD_SPECIFICATION.isd`), no sender (`senders: []`), and the warnings gathered while extracting, each with its source element for the caller to word:

```ts
{ code: 'supervision-left-out', source: Ref<'LN' | 'SupSubscription'> }
{ code: 'ied-reference-left-out', source: Ref<'IEDName' | 'ClientLN' | 'Association' | 'KDC'>, iedName: string }
{ code: 'input-incomplete', source: Ref<'ExtRef'>, missing: string[] }
{ code: 'process-lnode-left-out', source: Ref<'LNode'>, reason: 'target-not-carried' }
{ code: 'behavior-description-left-out', source: Ref<'BehaviorDescription'>, reason: 'partly-mapped' }
{ code: 'process-reference-cut', source: Ref<'SourceRef' | 'ControlRef'>, attributes: string[] }
```

Options of `ied`, each `true` by default:

- `labels`: `false` leaves no `Labels` in the file.
- `applications`: an `Application` holding a function the file holds is written with only what it may still name. `false` leaves every application out.
- `allocationRoles`: the same for an `AllocationRole`. `false` leaves them out.
- `powerSystemRelations`: the relations of the written functions to written equipment. `false` leaves them out.

The `kind` of ISD:

- `'instance'`: the ISD of the IED in the project, as the steps above write it: its name, the levels' names and every identifier as in the project, the project recorded as its source.
- `'template'`: a template serving every device of a frame agreement, tied to no project. The content is the same; what differs:
  - the IED is named `SPECIFICATION`, and the `Header` `ISD_SPECIFICATION`;
  - each level of the process part (`Substation`, `VoltageLevel`, `Bay`, `Line`, `Process`) is named `TEMPLATE`, unless another level of its tag sits beside it (an IED specified across two bays): levels side by side keep their names;
  - every reference in the file naming the IED follows (an `LNode`'s `iedName`, an `LNodeSpecNaming`, a `ConnectedAP`, a receiver of its own control block), and so does every path through a renamed level that its reference holds with a uuid (a `SourceRef` with its `sourceLNodeUuid`, a `Terminal` with its `cNodeUuid`); a path the reference holds with no uuid is written as the project has it and does not follow the renamed levels;
  - every element gets a uuid of its own, the references inside the file repointed onto them, so no identifier of the project is left;
  - the functions and applications, with what they hold, keep the lineage (`templateUuid`, `originUuid`) of the templates they were made from; every element outside them (the IED, its connections, the levels, an equipment holding a function) carries none;
  - no source file is recorded: no `SclFileReference` at the `Header`, and no `IEDSourceFiles` on the IED, the project's list left out too.

  `instantiate.ied` places a template whose substation frame is all `TEMPLATE` as a new IED as many times as wanted, each with a bay of its own; a template whose bays or voltage levels keep their names, side by side, is refused there with `SSD_SCOPE_AMBIGUOUS` unless they are linked, and the process part of a line or process template is not placed (the IED alone is).

```ts
await targetDoc.transaction(async (tx) => {
	const { warnings } = await tx.lifecycle.extract.ied({
		sourceQuery: sourceDoc.query,
		iedRef: { tagName: 'IED', id: 'selected-ied' },
		fileType: 'ISD',
		kind: 'instance',
		inputs: 'later-binding',
		issuer: 'Issuer',
		tool: 'Tool name',
		who: 'user@example.com',
	})
})
```

#### CID of a real IED

A CID is the file a real IED's configuration tool loads into the device: the IED as the project holds it, its own communication and the data types it needs.

```ts
tx.lifecycle.extract.ied(params: {
  sourceQuery: Scl.Query
  provenanceQuery?: Scl.Query        // the document recorded as its source; default sourceQuery
  iedRef: Scl.Ref<'IED'>
  fileType: 'CID'
  interactingIeds: 'none' | 'publishers' // required, no default
  includeSubstation?: boolean           // default false
  clientRefs?: 'keep' | 'cleanAbsent'    // default 'keep'
  tool: string
  who: string
  nameStructure?: string
  as?: 'new' | 'revision'           // default 'new'; 'revision' is refused
}): Promise<{ warnings: ExtractWarning[]; fileName: string; senders: CidSenderAdded[] }>
```

`interactingIeds` says which IEDs the file holds besides the selected one: none, or the IEDs its inputs are bound to with the part they send it, so that the tool can set up its subscriptions (`'publishers'`). There is no default: the caller states what the file holds.

Steps:

1. Refuse before anything is written, in this order: an omitted or unknown `interactingIeds`, an unknown `clientRefs`, then an `includeSubstation` that is not a boolean (`OPTION_NOT_AVAILABLE`); an IED the source does not hold (`ELEMENT_NOT_FOUND`) or one without a name (`ASSERTION_FAILED`); a specification IED (`IED_NOT_IMPLEMENTED`, `SCL2015`); an IED the project may hold only partly: one with the `fix` or `dataflow` engineering right whose `owner` is absent or not the project's `Header` id, the `provenanceQuery` document's when given (`IED_PARTIAL`, `SCL2021`, `meta: { ied, engRight, owner?, project? }`, `owner` and `project` when the IED holds an owner; a project naming itself in no `Header` id is `ASSERTION_FAILED` when an owner is compared); an IED none of whose connections holds an `Address` (`IED_NOT_CONNECTED`, `SCL2016`); a target already holding an `IED`, a `Substation`, a `Line` or a `Process` (`EXTRACTION_TARGET_NOT_EMPTY`); a source (the `provenanceQuery` document when given) registered with an extension other than `.ssd`, `.scd`, `.xml` or none (`OPTION_NOT_AVAILABLE`, `meta: { option: 'sourceExtension', value }`); `as: 'revision'` (`OPTION_NOT_AVAILABLE`). A `fileType` other than `'ISD'`, `'CID'` or `'IID'` is refused with `OPTION_NOT_AVAILABLE` (`meta: { option: 'fileType', value }`).
2. Write the CID history header (`fileType: 'CID'`, a uuid of its own) and record the project in the `Header` (its file name, version, revision and type, as for an ISD).
3. Write the IED as the project holds it: its name, uuids, manufacturer, values, control blocks, data sets, supervision logical nodes, vendor content, and its `IEDSourceFiles` and `MinRequestedSCDFiles` exactly as the source holds them; the data types its logical nodes use, no other.
4. Write the `Communication` holding its connections (addresses, GSE, SMV, physical connections) and their subnetworks, no connection of another IED.
5. Reduce the references to an IED the file does not hold:
   - an `ExtRef` bound to such an IED with no `intAddr` (made by a system tool) is left out (`input-removed`); with an `intAddr` it keeps its `intAddr`, `desc`, `pLN`, `pDO`, `pDA`, `pServT` and `uuid` and loses everything of its source: its signal and control block names and uuids, its `serviceType` (`input-unbound`); one then lacking `desc`, `intAddr` or `pDO` is told (`input-incomplete`);
   - an `ExtCtrl` bound to such an IED is kept and loses its signal (`input-unbound`): a system tool never creates or removes one that holds something of its own; one holding nothing but that binding is left out (`input-removed`);
   - an `Inputs` or `Outputs` left with no input or output of its own is left out, a `Private` it holds with it;
   - an input relative to the IED (`iedName="@"`), bound to it, or not bound, is written as it is;
   - `IEDName` and `ClientLN` naming such an IED: kept and told (`ied-reference-dangling`, the default: both lists are optional, and a report client reserves report instances in the device), or with `clientRefs: 'cleanAbsent'` left out and told (`ied-reference-left-out`); those naming the IED itself stay;
   - `Association` and `KDC` naming such an IED: kept and told (`ied-reference-dangling`), they are the device's configuration;
   - an `LGOS` or `LSVS` whose reference names a control block the file does not hold: kept and told (`supervision-source-absent`), its values are the device's data model.

With `interactingIeds: 'publishers'`, the file also holds each IED the selected IED receives from, cut to what it sends:

- the senders are read from its inputs: the control block an input names (by its names and its service, else by its control block uuid) and the logical node it names (by its names, else by its uuid; an input polling data names no control block); and every control block of another IED naming the selected IED as a receiver or report client, whether an input is bound to it or not;
- each sender keeps what that block or logical node references: the block, its data set and the members it lists, the logical devices and logical nodes they name with their LN0, the server with its authentication, the access point, the access points serving that server; the receivers and report clients of a sent block naming the selected IED (its tool reads them to find what is sent to it); everything else is left out (values, inputs and outputs, other receivers and report clients, associations, key distribution entries, services, security, texts, private content, every logical device, logical node, data set and control block nothing names);
- each sender is marked `engRight="fix"` (not engineered in the file), with the data types its kept logical nodes use;
- its connections on a kept access point are written with their address, physical connection and the GSE / SMV of what it sends; a sent data set member naming nothing the sender holds is written and told (`data-set-member-unresolved`);
- the senders count as held by the file: inputs bound to them are written as they are, receivers and report clients naming them stay under `clientRefs: 'cleanAbsent'`, a supervision of a sent block is not told.

With `includeSubstation: true` the file holds the substation part related to the IED: the frames (substation, voltage level, bay, function) holding the LNodes it implements, names and identifiers as in the project, data specifications keeping their mapping to the IED's logical nodes, no application, allocation role or power system relation; an LNode of another IED is left out, and an input or output specification naming it loses that link and is told (`process-reference-cut`).

Returns `fileName` (`<IED>.cid`), the senders and the warnings. What the file adds and what it removes or changes can be listed after saving from these two lists.

`senders` lists the IEDs the file holds besides the selected one, in document order: those `interactingIeds: 'publishers'` writes, none with `'none'`. Each is named by its record in the source, with its name and what it carries, each part in document order:

```ts
type CidSenderAdded = {
	ied: Ref<'IED'>
	name: string
	controlBlocks: Ref<'GSEControl' | 'SampledValueControl' | 'ReportControl'>[] // each with its data set, and its GSE / SMV when it has one
	logicalNodes: Ref<'LN0' | 'LN'>[] // those its sent data sets name, those an input polls, and the LN0 of each logical device kept
}
```

Each is written with `engRight="fix"`. The warnings:

```ts
{ code: 'input-removed', source: Ref<'ExtRef' | 'ExtCtrl'>, iedName: string }
{ code: 'input-unbound', source: Ref<'ExtRef' | 'ExtCtrl'>, iedName: string, attributes: string[] }
{ code: 'input-incomplete', source: Ref<'ExtRef'>, missing: string[] }
{ code: 'ied-reference-dangling', source: Ref<'IEDName' | 'ClientLN' | 'Association' | 'KDC'>, iedName: string }
{ code: 'ied-reference-left-out', source: Ref<'IEDName' | 'ClientLN'>, iedName: string }
{ code: 'supervision-source-absent', source: Ref<'LN'>, reference: string }
{ code: 'data-set-member-unresolved', source: Ref<'FCDA'> }
```

#### IID of a real IED

An IID is the file a real IED's configuration tool changes and hands back to the project: the IED alone, as the project holds it, its own communication and the data types it needs. The IED's name and every uuid are written as the project holds them, so the file names the same IED when it comes back.

```ts
tx.lifecycle.extract.ied(params: {
  sourceQuery: Scl.Query
  provenanceQuery?: Scl.Query        // the document recorded as its source; default sourceQuery
  iedRef: Scl.Ref<'IED'>
  fileType: 'IID'
  includeSubstation?: boolean           // default false
  tool: string
  who: string
  nameStructure?: string
  as?: 'new' | 'revision'           // default 'new'; 'revision' is refused
}): Promise<{ warnings: ExtractWarning[]; fileName: string; senders: CidSenderAdded[] }>
```

Steps:

1. Refuse before anything is written, in this order: an option only a CID takes (`interactingIeds`, `clientRefs`) or an `includeSubstation` that is not a boolean (`OPTION_NOT_AVAILABLE`, `meta: { option, value }`); an IED the source does not hold (`ELEMENT_NOT_FOUND`) or one without a name (`ASSERTION_FAILED`); a specification IED (`IED_NOT_IMPLEMENTED`, `SCL2015`); an IED the project holds only partly (`IED_PARTIAL`, as for a CID); a target already holding an `IED`, a `Substation`, a `Line` or a `Process` (`EXTRACTION_TARGET_NOT_EMPTY`); a source with an extension other than `.ssd`, `.scd`, `.xml` or none, and `as: 'revision'` (`OPTION_NOT_AVAILABLE`), as for a CID. An IED with no address is written: an IID's addresses are optional. Any other IED is written whoever owns it: an IED with the `fix` or `dataflow` right whose `owner` is the project's `Header` id (the project's own IED, frozen while its data flow is engineered elsewhere) is whole, and so is one held with the full right.
2. Write the IID history header (`fileType: 'IID'`, a uuid of its own) and record the project in the `Header`, as for a CID.
3. Write the IED as the project holds it, as for a CID, with its `IEDSourceFiles` and `MinRequestedSCDFiles` exactly as the source holds them (the minimum project files the IED needs, which the file carries back unchanged). An IED held with the full right and holding no `owner` (one with the `fix` or `dataflow` right and no owner is refused at step 1) gets the `Header` `id` of the project recorded as its source (the `provenanceQuery` document when given) as its owner (left absent, it would read as the IID's own); an IED owned by another project keeps its owner.
4. Write the `Communication` holding its own connections with their addresses, GSE, SMV and physical connections, as for a CID; none when the IED has no connection.
5. Keep every reference as the project holds it, and tell those naming an IED the file does not hold:
   - an `ExtRef` or `ExtCtrl` bound to such an IED keeps its whole binding, names and uuids (`input-bound-outside`): the project keeps its dataflow, the tool may only add internal addresses;
   - `IEDName`, `ClientLN`, `Association` and `KDC` naming such an IED: kept (`ied-reference-dangling`);
   - an `LGOS` or `LSVS` whose reference names a control block the file does not hold: kept (`supervision-source-absent`);
   - no other IED is written.

With `includeSubstation: true` the file holds the substation part related to the IED, as for a CID. Without it, the LNodes the IED implements are told in one warning (`bound-lnodes-not-carried`): the tool keeps the logical nodes they are bound to.

Returns `fileName` (`<IED>.iid`), no sender (`senders: []`: an IID holds the IED alone) and the warnings:

```ts
{ code: 'input-bound-outside', source: Ref<'ExtRef' | 'ExtCtrl'>, iedName?: string }
{ code: 'ied-reference-dangling', source: Ref<'IEDName' | 'ClientLN' | 'Association' | 'KDC'>, iedName: string }
{ code: 'supervision-source-absent', source: Ref<'LN'>, reference: string }
{ code: 'bound-lnodes-not-carried', ied: Ref<'IED'>, lnodes: Ref<'LNode'>[] }
{ code: 'process-reference-cut', ... }  // with includeSubstation, as for a CID
```

#### Process ICD of a real IED

A process ICD is the device type of a real IED the project holds, as a template: the IED named `TEMPLATE` with uuids of its own, bound to nothing, its connections without addresses, the data types it needs, and the part of the specification it implements with the project's identity, so that a project can place it again and tie it to that specification.

```ts
tx.lifecycle.extract.ied(params: {
  sourceQuery: Scl.Query
  provenanceQuery?: Scl.Query        // the document recorded as its source; default sourceQuery
  iedRef: Scl.Ref<'IED'>
  fileType: 'ICD'
  tool: string
  who: string
  nameStructure?: string
  as?: 'new' | 'revision'           // default 'new'; 'revision' is refused
}): Promise<{ warnings: ExtractWarning[]; fileName: string; senders: CidSenderAdded[] }>
```

Steps:

1. Refuse before anything is written, in this order: an option an ICD does not take (`interactingIeds`, `clientRefs`, `includeSubstation`: `OPTION_NOT_AVAILABLE`, `meta: { option, value }`); an IED the source does not hold (`ELEMENT_NOT_FOUND`) or one without a name (`ASSERTION_FAILED`); a specification IED (`IED_NOT_IMPLEMENTED`); an IED the project holds only partly (`IED_PARTIAL`, as for a CID); a target already holding an `IED`, a `Substation`, a `Line` or a `Process` (`EXTRACTION_TARGET_NOT_EMPTY`); a source with an extension other than `.ssd`, `.scd`, `.xml` or none, and `as: 'revision'` (`OPTION_NOT_AVAILABLE`). An IED with no address is written.
2. Write the ICD history header (`fileType: 'ICD'`, a uuid of its own) and record the project in the `Header`, as for a CID.
3. Write the IED named `TEMPLATE`, every element of it and of its connections with a uuid of its own and no `templateUuid` or `originUuid`, with its values, data sets, control blocks, services and original version as the project holds them. The project's state on the IED is not written: no `IEDSourceFiles`, no `MinRequestedSCDFiles`, no `owner`, no `engRight`.
4. Cut every binding: an `ExtRef` or `ExtCtrl` bound to any IED, the IED itself included, is written without its source; an `ExtRef` with no internal address (bound, or naming nothing) is left out with its `Inputs` once it holds no input of its own (a `Private` it holds going with it), and so is an `ExtCtrl` holding nothing but its binding, with its `Outputs` the same way (`input-removed`); a `ControlRef` of the substation part naming it loses its `extCtrlUuid`. `IEDName` and `ClientLN` are left out, and so are an `Association` and a `KDC` naming another IED (`ied-reference-left-out`); those naming the IED itself describe the device type and stay, naming `TEMPLATE`. An `LGOS` or `LSVS` whose reference names a control block of the IED itself is kept, its value following the rename (`TEMPLATELD1/LLN0.GooseOut`); one naming any other control block is kept with its instance value cleared, and told (`supervision-source-absent`). A default the type of such a node holds for the reference is shared by every node using the type, so it is not cleared: it is written as it is and told when it names anything (`supervision-default-not-cleared`, `{ source: Ref<'Val'>, reference: string }`), and it may name an IED of the project.
5. Write the `Communication` holding the IED's own connections, named `TEMPLATE`, without any address (the connection's, its GSE's and its SMV's, each told by `address-not-carried`); the physical connections and the GSE and SMV times stay.
6. Write the part of the substation the IED implements, as for a CID with `includeSubstation`, applications, allocation roles and power system relations included: its elements keep the project's names, uuids and lineage, apart from the substation, line or process holding it, named `TEMPLATE` when it is the only one at the top (an ICD carries one section whose highest level is named for no project: several side by side keep their names and are told by `top-levels-not-named`); the logical nodes name the IED `TEMPLATE` and its new uuids.

Returns `fileName` (`<IED>.icd`, the project's name for the IED), no sender and the warnings of a CID and an IID:

```ts
{ code: 'input-removed', source: Ref<'ExtRef' | 'ExtCtrl'>, iedName?: string }
{ code: 'input-unbound', source: Ref<'ExtRef' | 'ExtCtrl'>, iedName?: string, attributes: string[] }
{ code: 'ied-reference-left-out', source: Ref<'IEDName' | 'ClientLN' | 'Association' | 'KDC'>, iedName: string }
{ code: 'address-not-carried', source: Ref<'ConnectedAP' | 'GSE' | 'SMV'> }
{ code: 'supervision-source-absent', source: Ref<'LN'>, reference: string }
{ code: 'supervision-default-not-cleared', source: Ref<'Val'>, reference: string }
{ code: 'top-levels-not-named', levels: Ref<'Substation' | 'Line' | 'Process'>[] }
{ code: 'process-reference-cut', ... }  // as for a CID
```

#### `exportOptions`

```ts
query.lifecycle.exportOptions(params: { iedRef: Scl.Ref<'IED'> }): Promise<IedExportOption[]>
// IedExportOption = { fileType: 'ISD' | 'CID' | 'IID' | 'ICD', offered: true } | { fileType, offered: false, refusal: IedExportRefusal }
// IedExportRefusal = { key, meta: { ied } } | { key: 'IED_PARTIAL', meta: { ied, engRight, owner?, project? } }
```

The file types `extract.ied` writes for the IED, ISD, CID, IID then ICD, each offered or refused with the key and data of the error the export would throw (`IED_NOT_SPECIFICATION` for an ISD of a real IED, `IED_NOT_IMPLEMENTED`, `IED_PARTIAL` or `IED_NOT_CONNECTED` for a CID, `IED_NOT_IMPLEMENTED` or `IED_PARTIAL` for an IID or an ICD; the project is the document's own `Header` id): a menu shows the entries from it without deriving the rule again. An IED the document does not hold is refused as by the export (`ELEMENT_NOT_FOUND`), and so is a document naming itself in no `Header` id when an owner must be compared (`ASSERTION_FAILED`).

### Options

The three template extracts take `as` and `templateLink` (`ExtractOptions`); `extract.fsd` and `extract.asd` take `sections` too, `extract.fsd` `placement` (see its steps):

- `as` — the file written. `'new'` (default): a new template, a `Header` with a uuid of its own, version `0`, revision `1`. `'revision'`: a new revision of the template the element came from (its uuid, the next revision) — not available yet, refused with `OPTION_NOT_AVAILABLE` (`meta: { option: 'as', value: 'revision' }`) before anything is written.
- `sections` (`extract.fsd`; `extract.asd` takes `equipment` only) — what the function holds besides its logical nodes and subfunctions, each optional in an FSD, each written unless set `false` (`FunctionSections`):

  | Section                | Elements                                              | Where                                          |
  | ---------------------- | ----------------------------------------------------- | ---------------------------------------------- |
  | `dataSpecification`    | `DOS` (with its `SDS` / `DAS`)                        | under a logical node                           |
  | `inputs` / `outputs`   | `LNodeInputs` / `LNodeOutputs`                        | under a logical node                           |
  | `labels`               | `Labels`                                              | under the function, a logical node or its data |
  | `processResources`     | `ProcessResources`                                    | under the function                             |
  | `powerSystemRelations` | `PowerSystemRelations`                                | under the function                             |
  | `behaviorDescriptions` | `BehaviorDescription`                                 | under the function or a logical node           |
  | `variables`            | `Variable`                                            | under the function                             |
  | `equipment`            | `GeneralEquipment`, `ConductingEquipment`             | under the function                             |
  | `categories`           | the `FunctionCategory` trees classifying the function | beside it                                      |

  A section is left out at every depth of the function. A reference to what a section left out is cleaned up with the rest (a `PowerSystemRelation` to the function's equipment goes with the equipment).

- `templateLink` — whether the element extracted stays an instance of the template it was made from. `'keep'` (default): it keeps its `templateUuid` and `originUuid`, and the file reference it records — a copy of an instance is still one. `'break'`: it loses them, and so does what came with its instance (the elements below it, and for an application the functions it composes, unless an element records a source file of its own: a subfunction placed from another FSD, an application or a function placed from its file keeps its lineage and file reference, with what it holds). The `TEMPLATE` levels of an SSD carry no lineage either way.

### Progress

Each extract reports one progress plan on the transaction (`doc.state.progress`), whose main bar only moves forward;
the clones and type imports it runs show as the sub-bar (`step`), with their caption when they have one:

- `fsd`, `asd`, `ssd`: `Starting the file…` 1/20, `Copying the scope…` 15/20, `Linking copied elements…` 3/20,
  `Cleaning up…` 1/20.
- `ied`: `Checking the IED…` 1/20, `Reading the IED…` 4/20, `Writing the export…` 15/20.

The plan runs through `tx.progress.runInPlan`: when the extract returns or throws, the progress stack is back as the
extract found it, whoever catches the error. The commit that follows runs with its own plan.

### `ensureSubstationTemplateStructure`

Ensures the mandatory `TEMPLATE` hierarchy exists under the root `SCL`, creating each level if absent. Idempotent — safe to call multiple times.

```
SCL
└── Substation[name="TEMPLATE"]
    └── VoltageLevel[name="TEMPLATE"]
        └── Bay[name="TEMPLATE"]
```

```ts
ensureSubstationTemplateStructure(): Promise<{
  Substation: Scl.RawRecord<'Substation'>
  VoltageLevel: Scl.RawRecord<'VoltageLevel'>
  Bay: Scl.RawRecord<'Bay'>
}>
```

## Internal structure

`extract` composes shared **engine** + **layer** modules with its own extract-direction policy:

```
lifecycle/
  transplant/transaction/     generic clone mechanism (tx.lifecycle.transplant.deep)
    deep.ts                   clone + content-addressed type closure
    primitives/               clone-tree, clone-referenced
    resolve-structure-ref.ts  structural + ancestry placement
  layers/                     per-layer take-over, shared by extract & instantiate
    function/                 clone-function (cloneFunction, cloneFunctionCategories)
    application/              clone-application
    topology/                 root selection + frame reproduction + cloneTopologyContent (SSD take-over)
      ensure-topology-frame.ts    reproduces the structural frame by position (Substation/VL/Bay)
      reconcile-topology-frame.ts reconciles the frame's own content onto an existing instance
    ied/                      the IED part, the process part and the Communication of an ISD export
  linked-sections/            shared linked-section reading; discovery and placement stay with the caller
  extract/transaction/        the extract operation (this extension)
    fsd.ts , asd.ts , ssd.ts  file-type extractors
    ied.ts                    ISD export of a specification IED: IED part, process part, Communication
    ensure-substation-structure.ts , post-extraction-cleanup.ts
    function-sections.ts      the sections of a function an extract leaves out
    function-placement.ts     where an FSD holds its function, what a function template cannot hold
    instance-content.ts       what came with an instance: what breaking its template link reaches
```

> `transplant.deep` is the **mechanism**; `layers/` hold the per-layer **take-over**; `extract` adds the extract-direction **policy** (the sections left out, the placement, history, the template link kept or broken, clean-up). The type engine it composes is [`dataModel.importTypes`](./data-model#importtypes); the content-addressing behind that is [`signature.elementSignature`](./signature).

## Exported types

`IedExtractParams` and `ExtractWarning` are exported from `@dialecte/scl/v2019C1`. The IED parameters include reserved fields for unfinished extraction behavior; see the current limitations above.

The [`transplant`](./transplant) module exposes the parameter/result shapes of `deep` and its clone-policy configs for typing call sites.

```ts
import type {
	ImportDeepParams,
	ImportDeepResult,
	StripConfig,
	RetagRootConfig,
} from '@dialecte/scl/v2019C1'
```

| Type               | Description                                                                            |
| ------------------ | -------------------------------------------------------------------------------------- |
| `ImportDeepParams` | Parameters of `deep` (source, refs, `withTypes`, `omit` / `strip` / `retagRoot`).      |
| `ImportDeepResult` | Result of `deep` (`record`, `typeIdRemap`, `cloneMappings`).                           |
| `StripConfig`      | Attributes a clone drops — `{ scope: 'root' \| 'tree'; attributes: string[] }`.        |
| `RetagRootConfig`  | Direction-neutral root tagName retag — `{ from: Scl.ElementsOf; to: Scl.ElementsOf }`. |
