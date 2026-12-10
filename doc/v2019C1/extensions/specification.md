---
description: Specification extension for @dialecte/scl v2019C1 — what an allocation role holds, which IEDs implement it, and building a specification IED from logical nodes.
---

# Specification

The `specification` extension reads the specification side of a project: which logical nodes an allocation role holds
and how far they are implemented, and what is left to implement on a real IED; and it builds the data model of a
specification IED from logical nodes.

## Query methods

Access via `doc.query.specification`.

### `roleLNodes`

The logical nodes of an allocation role, the IEDs implementing them, and the ones not implemented yet.

```ts
doc.query.specification.roleLNodes(params: {
  allocationRole: Scl.Ref<'AllocationRole'>
}): Promise<RoleLNodes>

type RoleLNodes = {
  lnodes: Scl.Ref<'LNode'>[]                 // every LNode below the functions the role names, once, document order
  implementers: {
    ied: Scl.Ref<'IED'>
    name: string
    kind: 'implemented' | 'specification'    // the rule of lifecycle.classifyIeds
    lnodes: Scl.Ref<'LNode'>[]               // the role's LNodes this IED implements
  }[]                                        // document order of the IEDs
  unimplemented: Scl.Ref<'LNode'>[]          // LNodes no logical node implements
  unresolvedFunctionRefs: Scl.Ref<'FunctionRef'>[] // references naming no function
}
```

- **The functions of a role** — each `FunctionRef` names its function by `functionUuid`, else (no uuid, or one naming
  nothing) by its `function` path, as `reference.resolveReferencePaths` resolves it. A
  function nested in another one the role names adds nothing twice; LNodes of nested subfunctions and equipment
  functions count.
- **A role names no IED** — the implementers are read from the LNodes: the LN their `lnUuid` or their name path names
  (as `reference.resolveMappedLNodes`). An LNode left unassigned (`iedName` "None" or absent, no `lnUuid`) whose `DOS`,
  `SDS` or `DAS` names an LN by `mappedLnUuid` counts as implemented by that LN's IED (a real IED's, when its data names LNs of several IEDs): several LNodes implemented by one
  logical node keep their specification and document the mapping in their data.
- **Several IEDs, several roles** — one role may be implemented by several IEDs, and one IED may serve several roles:
  the answer lists every implementer, it never refuses.
- **Specification IEDs** — an LNode bound to a specification IED is listed under it with `kind: 'specification'`; it
  is specified, not implemented by a real device.
- Refuses with `ELEMENT_NOT_FOUND` when the document holds no such allocation role.
- A fixed number of reads, whatever the size of the role.

```ts
const { implementers, unimplemented } = await doc.query.specification.roleLNodes({ allocationRole })
// implementers → [{ ied, name: 'P1', kind: 'implemented', lnodes: [...] }]
// unimplemented → the LNodes still waiting for a device
```

### `toImplement`

What is still to implement on a real IED.

```ts
doc.query.specification.toImplement(params: { ied: Scl.Ref<'IED'> }): Promise<ToImplement>

type ToImplement = {
  specifiedAs: string[]                // the specification IED names of what the IED implements, sorted
  lnodes: Scl.Ref<'LNode'>[]           // LNodes specified on those names no real IED implements, document order
  otherImplementers: { ied: Scl.Ref<'IED'>; name: string }[] // other real IEDs implementing LNodes specified on them
  reason?: 'not-implemented-ied' | 'no-specification-name'
}
```

- **Specified as** — the `sIedName` of the `LNodeSpecNaming` of every LNode the IED implements: the naming keeps the
  specification once an LNode is mapped.
- **Still to implement** — every LNode of the process section (function templates left out) specified on one of those
  names that no real IED implements. Implemented counts every real IED, an LNode implemented with others by one logical
  node (its `DOS` / `SDS` / `DAS` naming the LN by `mappedLnUuid`) included. An LNode mapped to a specification IED is
  still to implement: it is specified, not implemented.
- **One specification IED, several real IEDs** — nothing in the data says which real IED an LNode left is meant for:
  it is listed for each, and `otherImplementers` names the other real IEDs sharing the specification.
- `reason: 'not-implemented-ied'` when the IED given is a specification IED; `reason: 'no-specification-name'` when no
  LNode it implements carries a specification IED name (never guessed from its own name). Both with empty lists.
- Refuses with `ELEMENT_NOT_FOUND` when the document holds no such IED. A fixed number of reads.

```ts
const { specifiedAs, lnodes, otherImplementers } = await doc.query.specification.toImplement({
	ied,
})
```

### `planIed`

What building a specification IED's data model from these logical nodes would create, bind, leave out or refuse,
without writing: the plan `tx.specification.buildIed` writes (same parameters, see below).

```ts
doc.query.specification.planIed(params: BuildIedParams): Promise<IedBuildPlan>

type IedBuildPlan = {
  lDevices: { inst: string; from: Scl.Ref<LNodeContainerTag> | 'lnode-ldInst'; existing?: Scl.Ref<'LDevice'> }[]
  logicalNodes: {
    lnode: Scl.Ref<'LNode'>; lDeviceInst: string; kind: 'LN0' | 'LN'
    identity: { prefix: string; lnClass: string; inst: string }; lnType: string
    existing?: Scl.Ref<'LN' | 'LN0'> // already built and bound to this LNode
  }[]
  added: { lDeviceInst: string; kind: 'LN0' | 'LPHD'; lnType: string }[] // LN0 and LPHD a logical device lacks
  leftOut: { lnode: Scl.Ref<'LNode'>; reason: 'implemented-elsewhere'; ied: Scl.Ref<'IED'> }[]
  openValuesUsed: { point: 'ldInst' | 'lnType'; element: Scl.Ref; value: string }[] // every value a rule gave
  refusals: { reason: BuildRefusalReason; ref?: Scl.Ref; detail: string }[] // empty when the build can be written
}
```

A fixed number of reads, whatever the number of logical nodes. Refuses with `ELEMENT_NOT_FOUND` when the document
holds no such IED or LNode.

## Transaction methods

Access via `tx.specification`.

### `buildIed`

Builds the data model of a specification IED from logical nodes and binds each logical node to its own.

```ts
tx.specification.buildIed(params: BuildIedParams): Promise<IedBuildResult>

type BuildIedParams = {
  ied: Scl.Ref<'IED'>                 // a specification IED
  lnodes: readonly Scl.Ref<'LNode'>[]
  server?: Scl.Ref<'Server'>          // required only when the IED has several servers
  prefixFromLeafSubFunction?: boolean // default false
  openValues?: { ldInst?: OpenValueRule<LdInstContext>; lnType?: OpenValueRule<LnTypeContext> }
  contextQuery?: Core.Query<Config>   // the document deciding name clashes and offering types; default the one built in
  ldNameAlsoFits?: readonly string[] // other IED names each logical device name must fit too (an IED renamed later)
  shellTypes?: readonly string[]      // the shell's LN0 and LPHD types, counted as the IED's own (copyIedShell)
  excludeFunctionalConstraints?: readonly string[] // values of these functional constraints left out (see Values)
  rederiveLDevices?: boolean          // a rebuild moves built logical nodes to the logical device their function now gives
}
type IedBuildResult = {
  plan: IedBuildPlan
  created: { lDevices: Scl.Ref<'LDevice'>[]; logicalNodes: Scl.Ref<'LN' | 'LN0'>[] }
  bound: Scl.Ref<'LNode'>[]
}
```

- **Logical devices** — an LNode's own `ldInst` names its logical device. Otherwise its nearest function or equipment
  function, or subfunction holding subfunctions, is one logical device; a subfunction holding none adds its logical
  nodes to the logical device of the function above it. The name is the function's: characters other than letters,
  digits and `_` become `_`, runs of `_` collapse, leading `_` go. Two elements of the document giving the same name
  each get the name of the level above them in front (`Q01_PROT`, `Q02_PROT`); the whole document decides, so a
  function's logical device has the same name in every IED built from it. A name still clashing, empty, or making the
  logical device name (IED name followed by the inst) longer than 64 is refused; with `ldNameAlsoFits`, the longest of
  the IED's name and those names counts. A logical device of that name already
  in the IED is reused only when it holds no logical node bound from another element.
- **Logical nodes** — one LN per LNode, its prefix, class, instance and type the LNode's; an `LLN0` LNode is the LN0.
  With `prefixFromLeafSubFunction`, an LNode without prefix in a subfunction holding none takes the subfunction's name
  as prefix (prefix, class and instance at most 13). Two LNodes giving one logical node in a logical device are refused.
- **Added** — every logical device gets an LN0 and an LPHD (`inst="1"`) when no LNode gives one.
- **Bound** — each LNode gets `lnUuid` = its logical node's uuid; its names and its specification naming follow.
- **Implemented elsewhere** — an LNode another IED implements is left out and listed in `plan.leftOut`; the rest is
  built.
- **Built again** — an LNode the IED already implements keeps its logical node: building twice writes nothing.
- **Open values** — no type is given for an LNode without `lnType`, nor for an added LN0 or LPHD, and the logical
  device of an LNode in no function has no name. The caller's `openValues` rules answer them; an answer is judged as
  the engine's own (a name: its pattern, its length, the clash rule; a type: one of the candidates of the class, in
  the document built in) and listed in `plan.openValuesUsed`. Without an answer the build is refused. An `lnType`
  naming no LNodeType is a broken reference: refused, never asked.
- Refuses before any write with `SPECIFICATION_BUILD_REFUSED`: `meta.refusals` lists every refusal, `meta.reason` is
  the first one's.

| reason                  | when                                                                                                                                         |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `not-specification-ied` | the IED is a real device's (an ICD or IID among its source files)                                                                            |
| `lnode-outside-process` | the LNode is not in a substation, line or process (a function template's)                                                                    |
| `server`                | the IED has no server, or several and none (or one it does not hold) is given                                                                |
| `no-function`           | the LNode has no `ldInst`, no function holds it and no `ldInst` rule names its logical device                                                |
| `ld-name`               | a logical device name empty, still clashing, too long, or already used by another element's logical device                                   |
| `ln-name`               | an LNode without valid instance, prefix and instance longer than 12, an LLN0 with a prefix, a subfunction name that does not fit as a prefix |
| `ln-collision`          | two LNodes giving one logical node, or a logical node of that identity already in the logical device                                         |
| `type-missing`          | no type: the LNode names none and no rule answers, or names a type the document lacks (a new LNode or one already bound)                     |
| `type-mismatch`         | the type is of another logical node class                                                                                                    |
| `open-value-invalid`    | a rule's answer fails the check the engine applies to its own                                                                                |

```ts
import { firstOf, firstOfClass, sameClassInTargetIed } from '@dialecte/scl/v2019C1'

const { plan, created } = await tx.specification.buildIed({
	ied,
	lnodes,
	openValues: { lnType: firstOf(sameClassInTargetIed, firstOfClass) },
})
```

### Values

`buildIed` also writes the values the logical nodes specify, in the same transaction, after their logical nodes.

- **What is copied** — every DAS holding at least one `Val`: its `Val`s (with `sGroup`), `valKind` (one of `Spec`, `Conf`, `RO`, `Set`, copied in that spelling when
  the DAS pads it with blanks) and `valImport` become those of the DAI at the same place below the built logical node (DOS → DOI, SDS → SDI, by `name` and `ix`).
  The values of an LLN0 LNode land on the logical device's LN0. A DAS without `Val`, and the mapping attributes
  (`mappedDoName`, `mappedDaName`, `mappedLnUuid`), are never written.
- **Left out, not refused** — a value whose data the logical node's type does not hold (`path-not-in-type`), or whose
  functional constraint (the `fc` of the first data attribute on its path) is in `excludeFunctionalConstraints`
  (`functional-constraint`), is listed in `plan.valuesLeftOut`; the build goes on. A `valKind` that is none of the four values is left out of the
  value alone: it is written without it and listed (`value-kind-invalid`); the value is "not written as specified",
  whole (the first two reasons) or in one attribute (this one). A DAI written without a `valKind` takes the one of its
  data attribute in the type (`Set` when the type gives none).
- **Built again** — a value the logical node already holds as specified is not planned; one it holds otherwise is
  planned with `existing` (its DAI): its `Val`s are replaced, and a `valKind` or `valImport` the specification no
  longer gives is cleared. A specified `valKind` that is none of the four values is not copied and does not clear: the DAI keeps the `valKind` it holds (the value is still replaced and listed as `value-kind-invalid`). A DAI whose DAS no longer holds a `Val` is left as it is.
- **Paths** — a value sits on a leaf: a path ending on a sub data object or a structured attribute, array data
  without its index, or an index on data that is no array is `path-not-in-type`. A type whose id several types of
  the document carry is not read, so its values are `path-not-in-type` too.

```ts
type IedValuePlan = {
	lnode: Scl.Ref<'LNode'>
	das: Scl.Ref<'DAS'>
	path: { doi: string; sdi: { name: string; ix?: string }[]; dai: { name: string; ix?: string } }
	vals: { value: string; sGroup?: string }[]
	valKind?: 'Spec' | 'Conf' | 'RO' | 'Set'
	valImport?: string
	existing?: Scl.Ref<'DAI'>
	keepsValKind?: true // the specification's valKind was refused: the DAI already there keeps its own
}
// IedBuildPlan gains: values: IedValuePlan[]; valuesLeftOut: { das: Scl.Ref<'DAS'>; reason: 'path-not-in-type' | 'functional-constraint' | 'value-kind-invalid' }[]
```

### `stageIsd`

Stages the ISD of a specification built from logical nodes: in an empty document (the transaction), the logical nodes
given with their frame, reset to their specification, and the IED built from them on a copy of a shell IED. Then
[`extract.ied`](./extract#ied) from that document, with the project as `provenanceQuery`, writes the ISD.

```ts
tx.specification.stageIsd(params: StageIsdParams): Promise<StageIsdResult>

type StageIsdParams = {
  sourceQuery: Core.Query<Config>      // the project; only read
  lnodes: readonly Scl.Ref<'LNode'>[]  // the project's LNodes the staged IED implements
  shell: { query: Core.Query<Config>; ied: Scl.Ref<'IED'> } // a specification IED copied as the staged IED
  iedName: string                      // the staged IED's name: the real IED's for an instance
  iedUuid?: string                     // stamped on the staged IED: the real IED's, so an instance ISD pairs with it
  build?: Pick<BuildIedParams, 'prefixFromLeafSubFunction' | 'openValues' | 'excludeFunctionalConstraints'>
}
type StageIsdResult = {
  ied: Scl.Ref<'IED'>        // the built IED in the staging document
  build: IedBuildResult      // what the build planned and wrote
  released: Scl.Ref<'LNode'>[] // the staged LNodes a project binding was released from
  shellLeftOut: Scl.Ref<'LDevice' | 'LN' | 'LN0' | 'Association'>[] // what the shell IED held: not copied
}
```

Steps, in the staging document:

1. Refuse before anything is written (`SPECIFICATION_STAGE_REFUSED`, `meta: { reason, stage: 'stageIsd', ref? }`): the
   document already holds an `IED`, a `Substation`, a `Line` or a `Process` (`target-not-empty`); no LNode is given
   (`no-lnodes`); the schema refuses `iedName` as an IED name (`ied-name`); the shell IED is a real device's
   (`shell-not-specification`, the IED classification of `lifecycle.classifyIeds`); a logical node of the shell IED whose
   `lnType` names an LNodeType the shell document lacks (`type-missing`, that LN as `ref`); an LNode the project does not hold, or
   holds outside its substations, lines and processes (`lnode-outside-process`, one in a function template for
   instance); an LNode whose `lnType` names an LNodeType the project lacks (`type-missing`, the type in the detail);
   checked in that order, the first refusing. An LNode given twice is staged once. A shell IED the
   shell document does not hold refuses with `ELEMENT_NOT_FOUND`.
2. Start the file (an SCD header; the ISD records the project, not this document).
3. Write the process frames of the LNodes as `extract.ied` frames an IED's: the levels, equipment and functions above
   them and what describes them, with the project's names and uuids and the LNodes' types. What the export changes
   on what it writes (the cut links, the specified naming, the removed data mappings) is not applied here: a link
   to an LNode left out stays as written, and the export cuts it.
4. Release every staged LNode to its specification, before any IED is in the document: its naming back from its
   `LNodeSpecNaming`, `lnUuid` removed, `iedName` `None` (see `dataModel` `releaseLNodeBindings`).
5. Copy the shell IED's shell only (`tx.specification.copyIedShell`, see [`copyIedShell`](#copyiedshell)): its attributes without `desc`, `Services`, each
   `AccessPoint` with its `Server`, no logical device and no logical node of its own, no source files, no lineage, the
   types of its LN0 and LPHD; named `iedName`, with `iedUuid` when given. What it held below its servers is listed in
   `shellLeftOut`.
6. Build the IED from the LNodes given ([`buildIed`](#buildied)), with the project as `contextQuery` (name clashes
   judged on the project, its types offered to the `lnType` rule) and each logical device name fitting both `iedName`
   and `SPECIFICATION`, the name a template export gives the IED. The build's refusals pass through
   (`SPECIFICATION_BUILD_REFUSED`). Once built, each LNode is specified on the built IED.

No `Communication` is written. The built logical devices and logical nodes get uuids of their own: the project holds
none to keep.

```ts
const staged = await scratch.transaction((tx) =>
	tx.specification.stageIsd({
		sourceQuery: project.query,
		lnodes,
		shell: { query: shellDocument.query, ied: shellIed },
		iedName: 'P1',
		iedUuid: realIedUuid,
		build: { openValues: { lnType: firstOfClass } },
	}),
)
await isd.transaction((tx) =>
	tx.lifecycle.extract.ied({
		sourceQuery: scratch.query,
		provenanceQuery: project.query,
		iedRef: staged.ied,
		fileType: 'ISD',
		kind: 'instance',
		inputs: 'later-binding',
		issuer: 'Issuer',
		tool: 'Tool name',
		who: 'user@example.com',
	}),
)
```

### Rebuilding

`buildIed` given at least one LNode already bound to the IED is a rebuild: it pairs each such LNode with the logical
node its binding names, and reports in `plan.rebuild` what changes and what it keeps. A build given new LNodes only is
a first build: it removes nothing, and its report is empty unless an LNode left out for a real IED is still specified on
the IED (see Implemented elsewhere below).

- **Logical devices** — a built logical node stays in the logical device it is in, even when its function was renamed
  or it was moved by hand; a new LNode of a function already built joins that function's logical device. With
  `rederiveLDevices: true`, every logical node goes to the logical device its function now gives: those that change
  are `moved` (what names them follows) and their LNode's specification naming takes the new `sLdInst`; an `ldInst`
  written in the specification before the first build is not kept. An LN0 never moves: the new logical device's LN0
  takes the binding: the LN0 of a logical device already there, or a new one built with the new logical device. The
  LN0 already there takes the LLN0 LNode's own `lnType` when it names one (`retyped` on that LN0, its values judged on
  it); an LN0 another LNode binds is refused `ln-collision`, and so is one two LNodes of the run would take: two LNodes
  never bind one logical node.
- **Renamed and retyped** — the specification naming (`sPrefix`, `sLnClass`, `sLnInst`) differing from the logical
  node's identity renames it in place (`renamed`, its uuid kept, what names it following); an `lnClass` the LNode's
  type does not have is refused `type-mismatch`. The LNode's `lnType` differing from the logical node's retypes it
  (`retyped`), the DAIs whose data the new type does not hold removed and listed. A typeless LNode keeps its logical
  node's type, no rule asked again.
- **Orphans** — in the logical devices the rebuild builds, a logical node (not an LN0, not an LPHD) no LNode binds is
  `removed` when nothing names it by uuid and it holds no control block, data set, log or inputs, else `keptInUse`
  with what uses it.
- **Implemented elsewhere** — a logical node of the IED no LNode binds (unbound, wherever it sits, in a logical device
  the run builds or not) whose LNode a real IED implements now (left out, its specification naming still naming it) is
  listed in `implementedElsewhere`, with that IED and its name. The run reports as a rebuild for it even when no LNode
  given stays bound to the IED. The match uses the specification naming as it stands: a naming changed before the run
  no longer names the logical node, and nothing else links them. A logical device outside the rebuild
  whose logical nodes are all orphans is listed in `orphanLDevices`, not removed. A logical device this run empties is
  removed: its LN0 and LPHD left, holding nothing in use and bound by no LNode that stays.
- **Untouched** — logical nodes bound by LNodes the rebuild was not given (`boundOutsideScope`), and LNodes whose own
  names differ from their logical node's (`drift`): listed, not acted on.
- **Order** — orphans are removed first, then renames and retypes, then adds, then moves, then values, then the
  emptied logical devices: a rename onto an identity a removal frees is applied; one onto an identity another logical
  node keeps is refused `ln-collision`.
- **Values** — `rebuild.values` counts the values planned on logical nodes built before: new DAIs and changed ones.
- No revision number is raised.

### `copyIedShell`

`tx.specification.copyIedShell` copies a template IED as the shell of an IED built from a specification. An ISD's IED is generated from the
specification (one logical node per LNode, LN0 and LPHD added, logical devices from the LNodes' `ldInst` or their
functions), so a template gives its shell only.

```ts
tx.specification.copyIedShell(params: CopyIedShellParams): Promise<CopyIedShellResult>

type CopyIedShellParams = {
  shell: { query: Core.Query<Config>; ied: Scl.Ref<'IED'> } // the template IED; only read
  iedName: string
  iedUuid?: string
}
type CopyIedShellResult = {
  ied: Scl.Ref<'IED'>       // the copied IED
  leftOut: ShellLeftOut[]   // logical devices, then access point logical nodes, then associations, not copied
  shellTypes: string[]      // the template's LN0 and LPHD types as imported: pass them to buildIed
}
```

What is copied: the IED's attributes but its `desc`, its `Services` (the minimum requirements of the IED), each
`AccessPoint` with its `Server` and `Authentication`, and the LNodeTypes of the template's LN0 and LPHD (with their
closure), so the LN0 and LPHD the build adds can take the template's types. A type the template does not hold is not
imported. What is not copied: every logical device of the template, its own LD0 included, with its logical nodes, data
sets, control blocks and inputs; a logical node of an access point; an association; the files the IED came from
(`IEDSourceFiles`, `MinRequestedSCDFiles`) and its `CheckoutID`; any lineage.

**The copied servers hold no logical device** until [`buildIed`](#buildied) writes them, in the same transaction. A
server is valid with at least one logical device: when the IED has several servers, the build fills the one it is
given, and the others are the caller's to remove before the commit. Pass `shellTypes` to `buildIed` (its `shellTypes`
option): the template's LN0 and LPHD types then count as types the IED uses, so `sameClassInTargetIed` picks them for
the LN0 and LPHD the build adds. A build adds an LN0 and an LPHD to every logical device it writes; the template's LD0
is not regenerated.

## Open values

A value the standard leaves open is never invented by the engine: the caller passes a rule, a pure synchronous
function from what the verb knows about the point to a value, or `undefined` to leave it open.

```ts
type OpenValueRule<Context, Value = string> = (context: Context) => Value | undefined
type OpenValues<Points> = { [Point in keyof Points]?: OpenValueRule<Points[Point]> }

type LdInstContext = {
	container: Scl.Ref<LNodeContainerTag>
	containerName: string
	derived?: string
}
type LnTypeContext = {
	kind: 'LN' | 'LN0' | 'LPHD'
	lnClass: string
	lnode?: Scl.Ref<'LNode'> // absent for an added LN0 or LPHD
	candidates: readonly { id: string; inTargetIed: boolean }[] // that class's LNodeTypes, document order
}
```

Built-in rules: `firstOf(...rules)` (the first rule answering), `sameClassInTargetIed` (a type a logical node of the
target IED already uses), `firstOfClass` (the first type of the class); the last two also by name in
`OPEN_VALUE_RULES`, for a caller that names a rule instead of passing a function.

## Exported types

```ts
import {
	BUILD_REFUSAL_REASONS,
	VALUE_LEFT_OUT_REASONS,
	firstOf,
	firstOfClass,
	OPEN_VALUE_RULES,
	sameClassInTargetIed,
	STAGE_REFUSAL_REASONS,
	TO_IMPLEMENT_REASON,
} from '@dialecte/scl/v2019C1'

import type {
	BuildIedParams,
	BuildOpenValues,
	BuildRefusal,
	BuildRefusalReason,
	FunctionTag,
	IedValuePlan,
	IedBuildPlan,
	IedBuildResult,
	LdInstContext,
	LnTypeContext,
	OpenValueRule,
	OpenValues,
	CopyIedShellParams,
	CopyIedShellResult,
	ShellLeftOut,
	StageIsdParams,
	StageIsdResult,
	StageRefusalReason,
	ValueLeftOut,
	ValueLeftOutReason,
	ValuePath,
	OtherImplementer,
	RoleImplementer,
	RoleLNodes,
	RoleLNodesParams,
	ToImplement,
	ToImplementParams,
	ToImplementReason,
} from '@dialecte/scl/v2019C1'
```
