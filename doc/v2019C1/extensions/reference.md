---
description: Reference extension for @dialecte/scl v2019C1 -- path building, resolution, and reverse-lookup for SCL reference elements.
---

# Reference

The `reference` module provides functions for working with SCL reference paths: query functions across **building** paths (write side), **resolving** them (read side) and one **reverse-lookup**, plus **transaction** helpers for remapping DataTypeTemplates type-id references (`applyTypeIdRemap`) and cloned uuid references (`applyUuidRemap`).

```ts
import { reference } from '@dialecte/scl/v2019C1'
```

## Overview

```
buildElementPath     <->  resolveElementPath    (element <-> canonical path string)
buildReferencePath   <->  resolveReferencePath   (REF attr value <-> target record)
                          findRefsPointingTo     (reverse: target -> all REF records)
buildMappedLNodePath <->  resolveMappedLNode     (mapped LNode <-> implementing LN)
                          resolveMappedData      (DOS/SDS/DAS -> implementing LN + data path)
```

| Function                | Direction | Input                                | Output                                                   | Use when                                                              |
| ----------------------- | --------- | ------------------------------------ | -------------------------------------------------------- | --------------------------------------------------------------------- |
| `buildElementPath`      | write     | `ref`                                | `ElementPath` (path string + segment-to-element mapping) | computing the path _to_ an element from its ancestry                  |
| `buildElementPaths`     | write     | many refs                            | `ElementPath` or `null`, per input                       | the paths of many elements, one read per ancestor level               |
| `buildReferencePath`    | write     | `reference` (REF element) + `target` | path value to store on the REF attribute                 | updating a REF element to point at a new target                       |
| `resolveElementPath`    | read      | raw path string                      | `TrackedRecord`                                          | inverse of `buildElementPath` -- walk tree by path string             |
| `resolveReferencePath`  | read      | REF record + path attribute name     | `{ record, qualifier }`                                  | inverse of `buildReferencePath` -- follow a REF to its target         |
| `resolveReferencePaths` | read      | many REF records + path attribute    | `{ record, qualifier }` or `undefined`, per input        | the targets of many REFs, their reads merged                          |
| `resolveTuple`          | read      | tuple reference draft + its parent   | `{ uuidAttribute, uuid, target }[]`, per pair named      | the uuids to write with a reference created by names                  |
| `resolveTuples`         | read      | many drafts + their parents          | `resolveTuple`'s answer, per input                       | the uuids of many references created by names, their reads shared     |
| `findRefsPointingTo`    | reverse   | target ref + optional container      | `ResolvedReference[]`                                    | find all REF records pointing to a given element                      |
| `buildMappedLNodePath`  | write     | mapped `LNode` attributes            | IED-section path string (or `null` when unmapped)        | computing the path to the IED `LN` that implements an `LNode`         |
| `resolveMappedLNode`    | read      | `LNode` record                       | `TrackedRecord` (`LN`/`LN0`)                             | resolving a mapped `LNode` to its implementing IED `LN`               |
| `resolveMappedLNodes`   | read      | many `LNode` refs                    | `LN`/`LN0` ref and IED ref, by LNode id                  | resolving many mapped `LNode`s with one read of the document          |
| `readSpecNamings`       | read      | many `LNode` refs or records         | `LNodeSpecNaming` record or `undefined`, per input       | reading the specified naming of many `LNode`s in at most 2 or 3 reads |
| `resolveMappedData`     | read      | `DOS`/`SDS`/`DAS` ref                | `MappedData` (`LN` ref + data path + origin)             | finding the data that implements a specified data object              |
| `getPathSegment`        | write     | a record (+ context)                 | `PathSegment` (segment + separator) or `null`            | the segment of one element, without a query                           |

### Name distinctions

- **`buildElementPath`** vs **`buildReferencePath`** -- element path is the canonical address of an element; reference path is the value stored on a REF attribute (which may include a qualifier, e.g. `.Pos.stVal`).
- **`resolveReferencePath`** vs **`resolveElementPath`** -- `resolveReferencePath` follows a REF record's stored attribute; `resolveElementPath` walks the tree directly from a raw string.
- **`findRefsPointingTo`** vs **`resolveReferencePath`** -- `resolveReferencePath(ref)` gives you the target _of_ one ref; `findRefsPointingTo(target)` gives you all refs _pointing at_ a target. Opposite direction.
- **`resolveMappedLNode`** vs **`resolveElementPath`** -- a mapped `LNode` has no path attribute pointing to its `LN`; the implementing identity is spread across `iedName`/`ldInst`/`prefix`/`lnClass`/`lnInst`. `resolveMappedLNode` reads its `lnUuid`, else composes the IED-section path from those attributes (via `buildMappedLNodePath`).

---

## buildElementPath

Computes the canonical path for any element from its ancestry chain. Returns an `ElementPath` containing the path string and a per-segment mapping back to the source element.

```ts
reference.query.buildElementPath(
  query: Scl.Query,
  ref: Scl.Ref<Scl.ElementsOf>,
): Promise<ElementPath | null>
```

### Return type

```ts
type ElementPath = {
	path: string // canonical path string, e.g. "S1/V1/B1/Protection"
	segments: PathSegmentWithRef[] // one entry per path segment
}

type PathSegmentWithRef = {
	segment: string // e.g. "S1", "Protection"
	separator: '/' | '.'
	ref: AnyRef // { tagName, id } of the element that produced this segment
}
```

```ts
const result = await reference.query.buildElementPath(query, { tagName: 'Function', id: 'func-1' })
// result.path -> "TEMPLATE/V1/B1/Protection"
// result.segments -> [
//   { segment: 'TEMPLATE', separator: '/', ref: { tagName: 'Substation', id: '...' } },
//   { segment: 'V1',       separator: '/', ref: { tagName: 'VoltageLevel', id: '...' } },
//   { segment: 'B1',       separator: '/', ref: { tagName: 'Bay', id: '...' } },
//   { segment: 'Protection', separator: '/', ref: { tagName: 'Function', id: 'func-1' } },
// ]
```

Returns `null` if the record is not found. The path is built by concatenating each ancestor's path segment (typically the `name` attribute) with `/`.

### Path segment rules

Most elements contribute their `name` attribute as segment. Special cases:

| Element    | Segment format                      | Example                   |
| ---------- | ----------------------------------- | ------------------------- |
| LN/LN0     | `prefix` + `lnClass` + `inst`       | `PXCBR1`, `LLN0`          |
| LNode      | its specified naming, see below     | `XCBR1`                   |
| LDevice    | `inst` attribute                    | `LD0`                     |
| SourceRef  | named among its siblings, see below | `Trip`, `Trip(1).general` |
| ControlRef | named among its siblings, see below | `TripCmd`, `TripCmd(2)`   |
| ExtRef     | `intAddr` attribute                 | `TrCmd.stVal`             |

**LNode names**: an `LNode` is named by the naming it was specified with, so binding it to an IED does not change the paths through it.

- While no IED is assigned to it (`iedName` unset or `None`), its own `prefix` + `lnClass` + `lnInst`, which are its specified naming; an edit of them is written to its `LNodeSpecNaming` too.
- Once one is, binding writes the IED's naming on the `LNode` (`Q0XCBR2`): the segment is `sPrefix` + `sLnClass` + `sLnInst` of its `LNodeSpecNaming` (`XCBR1`; the class read from the `LNode` when the naming has none), its own attributes when it has none.
- Editing, adding or removing its `LNodeSpecNaming` rebuilds the paths through it. On import, a path an earlier version wrote with the IED's naming (`S1/F1/Q0XCBR2.Pos`) still resolves and is written again as specified, also next to a uuid; the same holds for a signal name in a former form.

**SourceRef/ControlRef names**: a signal is named among the SourceRefs (ControlRefs) of its LNode.

- While no other SourceRef of the LNode has the same `input`, the name is the plain `input`: no instance, no `pDA`.
- Once one does, the name is `input(inputInst)`, then `.pDA` when `pDA` is set. The instance is written even when it is the schema default `1`.
- ControlRef: `output`, or `output(outputInst)` once another ControlRef has the same `output`.
- Adding, renaming or removing a SourceRef / ControlRef renames the references to the ones that share its name.
- A name is read back by comparing it with the names built for the candidates, never by splitting it: an `input` may itself hold a dot (`PTOC1.Op`).
- In the path of an `LNodeInputRef` / `LNodeOutputRef`, the name follows its LNode with `.` (`PTRC1.Trip`, `SF1/XCBR1.Oper`); the path before it is written from the function the `FunctionRef` names (see [`buildReferencePath`](#buildreferencepath)). The form with `/` before the signal (`SF1/XCBR1/Oper`) is read as a former form.

```ts
// Trip alone                          ->  "Trip"   (also with pDA="general", or inputInst="2")
// Trip pDA="general" + Trip pDA="q"   ->  "Trip(1).general", "Trip(1).q"
// Trip + Trip inputInst="2"           ->  "Trip(1)", "Trip(2)"
```

On import, the names an earlier version wrote (`Trip.general` for the only `Trip`, `Trip(2)` for the only one of instance 2, `Trip` for instance 1 of several) still resolve, and so does a name written with its instance and data attribute for the only signal of its name (`AmpSv(1).instMag.i`, `TripCmd(1)`): it names that signal as the shorter name does. A signal role path written with `/` before the signal (`SF1/PDIS1/AmpSv`) is read too, and written with `.` (`SF1/PDIS1.AmpSv`), as an `InputVar` does. Each is written again in the standard form, also next to its uuid, as is an `InputVar` / `OutputVar` name. A former path that two signals answer (through two LNodes bound to IEDs under the same naming) names neither: it is left unresolved.

**Moves**: an element moved with `tx.move` keeps its record id, its uuid and its lineage (`templateUuid`, `originUuid`); the commit follows all the moves of a transaction at once, from one read of the document.

- The paths of the moved subtrees and of every reference naming an element in them are written again (a `ConnectivityNode`'s `pathName`, a `Terminal`'s level names); a path reference waiting with no uuid for the place an element moves to gets its uuid. A move undone in the same transaction (A to B to A) is none.
- A reference named from its own place keeps its target only while the target stays in reach: an `ancestor-name` target held above the referrer, a `scoped-name` target in the referrer's scope element, a `behavior-description` target at or below the element holding the behaviour. Out of reach, it is unbound as on a delete of its target: cleared when it holds content of its own (`SourceRef`, `ControlRef`, `InputVar`, `OutputVar`), else deleted.
- A `Terminal` (or `NeutralPoint`) a move leaves naming a node its container may not name is removed with what it holds: a terminal of a substation names the nodes of that substation, one of a line the nodes of that line or of a substation; one of a process is not restricted. A pair already across containers, and a terminal of the grounded node, are left as they are.
- An element of the extension namespace moved under an element of the default one is placed in a `Private` of its namespace, as on create; a container a move leaves holding nothing goes, as after a delete.
- A logical node moved to another logical device of its IED, or a logical device moved to another access point of its IED, is followed: every tuple reference naming what moved by its uuid (an `LNode`, an `ExtRef`, an `FCDA`, a `ClientLN`, an `IEDName`, an `Association`, an `ExtCtrl`) takes its names at the new place, an `LNode` as on a rebinding; a reference naming the new place by names only takes the uuid of what now stands there, as after a rename; a mapped name (`DOS` / `SDS` / `DAS`) stays as it is, being written within its logical node; a `LogControl` with no `ldInst` gets the `inst` of the device it was in, so it keeps naming the same log; the addresses (`GSE` / `SMV`) of a moved device's control blocks go to its new access point's `ConnectedAP` on the same subnetwork, their record and address kept, and a device whose new access point has no connection there refuses the commit (`MOVE_NOT_FOLLOWED`). A move into a logical device already holding a logical node of the same prefix, class and instance commits as a rename to it does.
- A moved subtree holding what references name by its place, which a move does not follow yet, refuses the commit (`MOVE_NOT_FOLLOWED`, see [errors](../api/errors.md)): a logical node or a logical device moved to another IED, an access point, a control block, what sits only below a logical node (a data instance, a data set, an input), or a reference reading its IED from where it sits moved away from it (a GOOSE or sampled value address moved to another connection, a served access point). A reference naming its IED outright (an `LNode`, a `ConnectedAP`) moves as it is, and so does a subtree holding none of these, wherever it goes.

**Object reference values**: a value of a data instance of an IED whose data attribute is of the basic type `ObjRef` names an element by its names, as a text (`P1LD0/Q0XCBR1.Pos.stVal`, `P1LD0/LLN0.gcb1`). When its effective `valImport` is true (its `DAI`'s, else its data attribute's), it follows a rename of what it names, in every IED of the document. The commit gathers every rename of the transaction at once, from the names each element was first seen with in it (as created, or before its first update) to those it is left with, and moves each value once: a placement creating an IED `TEMPLATE` and numbering or naming it, several renames at once, two IEDs swapping their names.

- an IED renamed: the names of its logical devices made of its name and their `inst` (`P1LD0` to `P9LD0`), a device having an `ldName` included (a value may name it either way); the names by `ldName` stay;
- a logical device renamed (`inst`, `ldName`): its names, and in the values of its own IED its `@inst` (`@LD0/...` to `@LD1/...`); a device given an `ldName` is named by it from then on, one losing it by its IED's name and its `inst` again;
- a logical node (`prefix`, `lnClass`, `inst`) or a control block (`GSEControl`, `SampledValueControl`, `ReportControl`, `LogControl` `name`) renamed: the names below its logical device, the data path after them kept.

A value naming an element by its uuid (`#UID...`), a value that is not imported (`valImport` false) and a text that is not an object reference stay as they are, and so do the values of a data type (`DA`, `BDA`) and of a specification (`DAS`). While another IED went by the name the renamed element's IED had, only the values of the renamed element's own IED follow (a copy not renamed yet, an IED placed beside one still named `TEMPLATE`). A clone created under its final name is no rename: a pass naming cloned IEDs moves their values with `objectReferenceValueUpdates` and its own renames.

Moves are not followed: an element moved to another logical device of its IED keeps the values naming it where it was, and one moved and renamed in one transaction has its former names read under its new parent. A value by uuid that replaces only the logical device (`#UID<uuid>/Q0XCBR1.Pos`) still writes the logical node by its name after it: a rename of that logical node does not move it.

---

## buildElementPaths

The paths of many elements (`doc.query.reference.buildElementPaths`), each exactly as [`buildElementPath`](#buildelementpath) builds it, one entry per input in input order.

```ts
reference.query.buildElementPaths(
  query: Scl.Query | Scl.Transaction,
  params: { refs: readonly (Scl.Ref<Scl.ElementsOf> | Scl.TrackedRecord<Scl.ElementsOf> | Scl.RawRecord<Scl.ElementsOf>)[] },
): Promise<(ElementPath | null)[]>
```

```ts
const paths = await reference.query.buildElementPaths(query, { refs: lnodes })
paths.map((path) => path?.path ?? '') // -> one label per LNode, in input order
```

`null` for a ref that names no element and for an element with no segment of its own (the root, a transparent container such as `AccessPoint`, a type). An element given several times answers the same path at each position. A record given is read again: the path is of the element as the query sees it, inside a transaction as staged. A ref naming an element of another tag refuses the whole call with `ELEMENT_TAGNAME_MISMATCH`, no path answered: give refs that match their elements, or build their paths one by one to keep the others.

The elements are read in one read, their ancestors one read per ancestor level (an ancestor shared by several elements is read once), the siblings of the signals among them in at most 3 reads and the spec namings of the LNodes on their paths in at most 2: the reads follow the depth of the tree, not the number of elements. `buildElementPath` is this call for one element.

---

## getPathSegment

The segment a reference path gives one element, read from the record alone — no query. Cheaper than `buildElementPath` when only that question matters. Exported from `@dialecte/scl/v2019C1` with its result type `PathSegment`.

```ts
import { getPathSegment } from '@dialecte/scl/v2019C1'

getPathSegment(
  record: AnyRawRecord,
  context?: {
    siblings?: readonly AnyRawRecord[] // the children of its parent, itself included — for a signal, named among them
    specNaming?: AnyRawRecord          // its `LNodeSpecNaming` — for an LNode, named by its specified naming
  },
): { segment: string; separator: '/' | '.' } | null
```

`null` when a path cannot address the element: a transparent container (`AccessPoint`, `Server`) or an element without identifiable attributes. Without `siblings` a signal is taken as the only one of its name; without `specNaming` an LNode is named by its own attributes.

```ts
getPathSegment(lnode, { specNaming }) // -> { segment: 'XCBR1', separator: '/' }
getPathSegment(sourceRef, { siblings }) // -> { segment: 'Trip(1).general', separator: '.' }
```

---

## buildReferencePath

Builds the path value to store on a REF element's path attribute when pointing at a given target.

```ts
reference.query.buildReferencePath(
  query: Scl.Query,
  params: {
    reference: Scl.Ref<Scl.ElementsOf>   // the REF element
    referenceRecord?: Scl.TrackedRecord<Scl.ElementsOf> // the REF element's record, when already read
    target: Scl.Ref<Scl.ElementsOf>      // the element it points to
    targetPath?: ElementPath             // the target's path, when already read (several references to one target)
  },
): Promise<string | null>
```

```ts
// Update a FunctionRef to point at a new Function
const path = await reference.query.buildReferencePath(query, {
	reference: { tagName: 'FunctionRef', id: 'fref-1' },
	target: { tagName: 'Function', id: 'func-1' },
})
// -> "TEMPLATE/V1/Protection"

// For lnode resolution, the DO/DA qualifier comes from the companion names
const path = await reference.query.buildReferencePath(query, {
	reference: { tagName: 'SourceRef', id: 'sref-1' },
	target: { tagName: 'LNode', id: 'lnode-1' },
})
// -> "TEMPLATE/V1/B1/PXCBR1.Pos.stVal"  (qualifier from sourceDoName/sourceDaName)
```

Derives the resolution strategy from `UUID_REFERENCE_PAIRS` using the reference and target tag names. Returns `null` if no pair matches or the path is unresolvable.

Element-specific behaviour:

- **lnode** refs (`SourceRef`, `ControlRef`, `ProcessEcho`, `LNodeDataRef`): the DO/DA qualifier is taken from the companion `*DoName`/`*DaName` attributes when the stored path already carries one, or when the reference has no path yet; a stored path that stops at the LN level stays companions-only.
- **behavior-description** refs (`InputVar`, `OutputVar`): a local path, from the parent of the `BehaviorDescription` down to the target, that parent left out. `dataName` ends with the companion DO[.DA]: `Pos.stVal` when the target is the `LNode` holding the `BehaviorDescription`, `XCBR1.Pos.stVal` from its `Function`. `inputName` / `outputName`: `Trip` from the `LNode`, `XCBR1.Trip` from its `Function`. `null` when the target is not below that parent.
- **signal role** refs (`LNodeInputRef`, `LNodeOutputRef`, `LNodeDataRef`, `scope: 'function'` in `UUID_REFERENCE_PAIRS`): the path from the function the referrer's `FunctionRef` names (a `Function`, `SubFunction`, `EqFunction` or `EqSubFunction`) down to the target, that function left out. The levels are joined with `/` down to the `LNode` and the signal follows it with `.`: `PTRC1.Trip` and `SF1/XCBR1.Oper` from a `Function`, `XCBR1.Oper` from its `SubFunction` `SF1`; `data` ends with the DO[.DA] after the `LNode` (`XCBR1.Pos.stVal`). A target that is not below that function is written with its absolute path. Renaming the function leaves the paths as they are. Read back from the function the `FunctionRef` names. On import, two former forms still resolve and are written again in this form, also next to a uuid: the path with `/` before the signal (`SF1/XCBR1/Oper`), and the path written from the nearest `Function` or `EqFunction` above the one the `FunctionRef` names (`SF1/XCBR1/Oper` under a `FunctionRef` to `SF1`), as is the absolute path. The keys are tried in that order, the form written now first, so a signal whose name holds a `/` is found by the name as written. A former path with `/` before a signal whose name holds a `/` matches no key: it resolves by its uuid only. A former-form value naming an element outside the function the `FunctionRef` names resolves, by that key order, to an element of the same name inside it when there is one; beside its uuid it is reported as an `incoherent-reference` and written from the uuid. A `FunctionRef` whose uuid names nothing but whose path names a function takes that function as the base. A `FunctionRef` whose uuid and path name no function gives no base: its signal role paths are written absolute and read as written, so a path naming nothing is reported as an `unresolved-reference`. Retargeting a `FunctionRef` rebuilds the paths of the signal role references below it, and so does repointing the references of a cloned application, whatever the order of the writes.
- **mapped data** (`DOS`/`SDS`/`DAS`): returns `null` — `mappedDoName`/`mappedDaName` is a data path inside the logical node named by `mappedLnUuid`, not a path to the target element. The hooks store it (see [Automatic coherence](#automatic-coherence-record-hooks)); read it with [`resolveMappedData`](#resolvemappeddata).

---

## resolveElementPath

Resolves a canonical SCL path string to the record it points to. Inverse of `buildElementPath`.

```ts
reference.query.resolveElementPath(
  query: Scl.Query | Scl.Transaction,
  path: string,
): Promise<Scl.TrackedRecord<Scl.ElementsOf> | undefined>
```

```ts
const record = await reference.query.resolveElementPath(query, 'TEMPLATE/V1/B1/CE1')
// -> TrackedRecord for ConductingEquipment name="CE1"
```

Walks the tree from root, matching each path segment against children. Transparent elements (`AccessPoint`, `Server`) are traversed automatically -- they don't appear in the path but are crossed during tree walk.

---

## buildMappedLNodePath

Composes the canonical IED-section path of the `LN` that implements a mapped `LNode`, from the LNode's implementation attributes.

```ts
reference.query.buildMappedLNodePath(
  attrs: MappedLNodeAttributes,
): string | null
```

```ts
type MappedLNodeAttributes = {
	iedName?: string
	ldInst?: string
	prefix?: string
	lnClass?: string
	lnInst?: string
}
```

```ts
reference.query.buildMappedLNodePath({
	iedName: 'IED1',
	ldInst: 'LD0',
	prefix: '',
	lnClass: 'XCBR',
	lnInst: '1',
})
// -> "IED1/LD0/XCBR1"
```

A mapped `LNode` carries the identity of the IED `LN` that implements it. Returns `null` for an unmapped `LNode` (`iedName="None"` or missing) or when `ldInst`/`lnClass` are absent. The LN segment is `prefix + lnClass + lnInst`.

---

## resolveMappedLNode

Resolves a mapped `LNode` to the IED `LN` (or `LN0`) that implements it. Inverse of `buildMappedLNodePath` paired with `resolveElementPath`.

```ts
reference.query.resolveMappedLNode(
  query: Scl.Query | Scl.Transaction,
  lnode: Scl.TrackedRecord<'LNode'>,
): Promise<Scl.TrackedRecord<Scl.ElementsOf> | undefined>
```

```ts
const ln = await reference.query.resolveMappedLNode(query, lnodeRecord)
// -> TrackedRecord for the implementing LN, or undefined
```

A truthy `lnUuid` decides alone: one naming nothing resolves to `undefined`, whatever the names say, and one naming a logical node resolves to it even with `iedName="None"`. Without one, `iedName`/`ldInst`/`prefix`/`lnClass`/`lnInst` compose the IED-section path via `buildMappedLNodePath`, so an LNode with `iedName="None"` and no `lnUuid` resolves to `undefined`. A logical node of a vendor payload is never the answer. One call does not read the whole document; for several LNodes, call `resolveMappedLNodes` once.

---

## resolveMappedLNodes

Which `LN` or `LN0` implements each of many LNodes, and in which IED, with one read of the document.

```ts
reference.query.resolveMappedLNodes(
  query: Scl.Query | Scl.Transaction,
  params: { lnodes: readonly Scl.Ref<'LNode'>[] },
): Promise<ReadonlyMap<string, { ln: Scl.Ref<'LN' | 'LN0'>; ied: Scl.Ref<'IED'> }>>
```

```ts
const mapped = await reference.query.resolveMappedLNodes(query, { lnodes })
mapped.get(lnode.id)?.ied // -> the IED implementing that LNode, or undefined
```

The map is keyed by LNode id, an LNode nothing implements being absent. A truthy `lnUuid` decides alone, even when it names nothing; otherwise the complete name path of the LNode. A logical node inside a `Private` is vendor payload and is never the answer, wherever it sits and whatever it carries. The LNodes asked about are answered from their own attributes, wherever they sit: a caller that must leave out vendor LNodes chooses the ones it asks about.

---

## readSpecNamings

The `LNodeSpecNaming` of each of many LNodes, directly under it or in one of its `Private`s, in at most 2 store reads (records), at most 3 with refs, whatever their number.

```ts
reference.query.readSpecNamings(
  query: Scl.Query | Scl.Transaction,
  params: { lnodes: readonly (Scl.Ref<'LNode'> | Scl.TrackedRecord<'LNode'> | Scl.RawRecord<'LNode'>)[] },
): Promise<(Scl.TrackedRecord<'LNodeSpecNaming'> | undefined)[]>
```

```ts
const [naming] = await reference.query.readSpecNamings(query, { lnodes })
naming ? readAttribute({ record: naming, name: 'sLnClass' }) : undefined // -> the specified class of the first LNode
```

One entry per input, in input order: `undefined` for a ref that names no element (or an LNode without one). An LNode given several times answers the same naming at each position. Import and commit give every LNode a naming, so a stored LNode always has one. A ref naming an element that is not an LNode is refused with `ELEMENT_TAGNAME_MISMATCH`.

---

## resolveMappedData

The data that implements a `DOS` / `SDS` / `DAS`: the `LN` (or `LN0`) of an IED and the path to the data inside it.

```ts
reference.query.resolveMappedData(
  query: Scl.Query | Scl.Transaction,
  params: { reference: Scl.Ref<'DOS' | 'SDS' | 'DAS'> },
): Promise<MappedData | undefined>

type MappedData = {
  ln: Scl.Ref<'LN' | 'LN0'>
  dataPath: readonly string[] // one segment per DO / SDO / DA / BDA, an array element as `name(n)`
  origin: 'own' | 'default'
}
```

A record that names nothing follows its **default**: its parent `DOS`/`SDS` extended by its own name, or for a `DOS` the logical node its `LNode` is mapped to (`lnUuid`, else the identity it names) and its own name. Only a record that is implemented elsewhere carries `mappedDoName`/`mappedDaName` and `mappedLnUuid`; the name is the path from that logical node, always starting at the data object (`Health`, `PhV.phsB`, `Ind2.stVal`).

```xml
<LNode iedName="VENDOR" ldInst="LD0" lnClass="PTOC" lnInst="1" lnUuid="ptoc1-uuid">
  <Private type="eIEC61850-6-100">
    <eIEC61850-6-100:DOS name="Op"/>                                                   <!-- PTOC1, Op            (default) -->
    <eIEC61850-6-100:DOS name="Mod" mappedDoName="Health" mappedLnUuid="ptoc1-uuid">  <!-- PTOC1, Health        (own)     -->
      <eIEC61850-6-100:DAS name="ctlModel"/>                                           <!-- PTOC1, Health.ctlModel (default) -->
    </eIEC61850-6-100:DOS>
    <eIEC61850-6-100:DOS name="Str">
      <eIEC61850-6-100:DAS name="general" mappedDaName="Ind1.stVal" mappedLnUuid="ggio1-uuid"/> <!-- GGIO1, Ind1.stVal (own) -->
    </eIEC61850-6-100:DOS>
  </Private>
</LNode>
```

Other stored forms are read as well; the import and the hooks store them in canonical form:

| Stored                                                                 | Read as                                                                                                                                  |
| ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `mappedLnUuid` + path                                                  | that logical node, that path                                                                                                             |
| `mappedLnUuid` + absolute reference                                    | that logical node, the data part of the reference; the import warns `incoherent-reference` when the reference names another logical node |
| `mappedLnUuid` only                                                    | that logical node, the default data path                                                                                                 |
| path only                                                              | the logical node the `LNode` is mapped to, that path                                                                                     |
| absolute reference only                                                | the logical node found by path, the data part                                                                                            |
| a logical node absent from the file, or no `LNode` mapping and no name | `undefined`                                                                                                                              |

---

## resolveReferencePath

Resolves a REF record's path attribute to the target record. Inverse of `buildReferencePath`.

```ts
reference.query.resolveReferencePath(
  query: Scl.Query | Scl.Transaction,
  record: Scl.TrackedRecord<Scl.ElementsOf>,
  pathAttribute: string,
): Promise<{ record: Scl.TrackedRecord<Scl.ElementsOf>; qualifier?: string } | undefined>
```

```ts
// Direct resolution: FunctionRef -> Function
const result = await reference.query.resolveReferencePath(query, functionRefRecord, 'function')
// -> { record: <Function "Protection"> }

// LNode resolution with qualifier: SourceRef -> LNode + DO/DA
const result = await reference.query.resolveReferencePath(query, sourceRefRecord, 'source')
// -> { record: <LNode PXCBR1>, qualifier: "Pos.stVal" }

// BehaviorDescription resolution: InputVar -> SourceRef (via UUID)
const result = await reference.query.resolveReferencePath(query, inputVarRecord, 'inputName')
// -> { record: <SourceRef input="Operate"> }
```

For a `DOS`/`SDS`/`DAS` it answers with [`resolveMappedData`](#resolvemappeddata): `record` is the implementing `LN`/`LN0` and `qualifier` the data path, also when the record names nothing and follows its default.

### Resolution strategy

The function uses a **UUID-first** approach:

1. **UUID path (fast, exact)** - reads the companion UUID attribute (e.g. `inputUuid`, `lnodeUuid`, `functionUuid`) and finds the target by exact UUID match. Handles all disambiguation cases including multiple SourceRefs with the same `input` but different `pDA`.
2. **Path fallback** - if the UUID attribute is absent or stale (target deleted), falls back to path-based resolution: parses the path value, splits into segments, and finds the target via segment matching + ancestry verification.

| Strategy               | UUID attribute example | Qualifier extraction                                        |
| ---------------------- | ---------------------- | ----------------------------------------------------------- |
| `direct`               | `functionUuid`         | none                                                        |
| `lnode`                | `sourceLNodeUuid`      | DO.DA suffix (e.g. "Pos.stVal")                             |
| `behavior-description` | `inputUuid`            | pathValue for `dataName`, none for `inputName`/`outputName` |
| `ied-address`          | `extCtrlUuid`          | none                                                        |

::: tip
UUID resolution is always preferred: one attribute lookup, unambiguous. The path fallback exists for legacy data without UUID attributes.
:::

To resolve many REFs, call [`resolveReferencePaths`](#resolvereferencepaths) once rather than this function in a loop.

---

## resolveReferencePaths

The targets of many REF records (`doc.query.reference.resolveReferencePaths`), each exactly as [`resolveReferencePath`](#resolvereferencepath) resolves it, one entry per record in input order.

```ts
reference.query.resolveReferencePaths(
  query: Scl.Query | Scl.Transaction,
  params: { records: readonly Scl.TrackedRecord<Scl.ElementsOf>[]; pathAttribute: string },
): Promise<({ record: Scl.TrackedRecord<Scl.ElementsOf>; qualifier?: string } | undefined)[]>
```

```ts
const targets = await reference.query.resolveReferencePaths(query, {
	records: sourceRefs,
	pathAttribute: 'source',
})
targets.map((target) => target?.record.id) // -> the LNode each SourceRef names, in input order
```

`undefined` where `resolveReferencePath` answers it: a record whose tag has no pair for `pathAttribute`, a record without a value, a path naming nothing. A record given several times answers the same target at each position. Inside a transaction the staged writes answer.

Each record runs the steps of `resolveReferencePath`; the reads of all the records are merged: one attribute lookup per target tag and attribute with every value asked (the uuid fast path, names, classes), the ancestors in one read per level, the paths of the signals searched one candidate per record at a time, each round of candidates in one `buildElementPaths`, each signal tag read once. A `DOS`/`SDS`/`DAS` reads its mapped data on its own. One record never costs more reads than before; 13 behavior variables naming signals by path: 31 store reads, was 837 one by one. When a read is refused (a record whose parent link names an element of another tag), every record still runs to its end, then the call throws the first error in input order.

## resolveTuple

The element each pair of a tuple reference (`ExtRef`, `FCDA`, `IEDName`, `ClientLN`, `GSE`/`SMV`...) names by its names (`doc.query.reference.resolveTuple`), read as the commit reads them, for a reference about to be written below `parent`.

```ts
reference.query.resolveTuple(
  query: Scl.Query | Scl.Transaction,
  params: {
    reference: { tagName: string; attributes: Readonly<Record<string, string>>; value?: string }
    parent: Scl.Ref<Scl.ElementsOf>
  },
): Promise<{ uuidAttribute: string; uuid: string; target: Scl.Ref<Scl.ElementsOf> }[]>
```

```ts
const pairs = await doc.query.reference.resolveTuple({
	reference: {
		tagName: 'ExtRef',
		attributes: {
			iedName: 'IED7',
			ldInst: 'LD1',
			lnClass: 'XCBR',
			lnInst: '2',
			doName: 'Pos',
			intAddr: 'pos2',
		},
	},
	parent: inputs,
})
// -> [{ uuidAttribute: 'lnUuid', uuid: 'xcbr2', target: { tagName: 'LN', id: 'xcbr2' } }]
const attributes = {
	...names,
	...Object.fromEntries(pairs.map(({ uuidAttribute, uuid }) => [uuidAttribute, uuid])),
}
```

One entry per pair whose names name exactly one element, in the registry's order: nothing for a pair naming no element, several (a GOOSE and a report sharing a name, the input saying no service), an element in vendor payload, a pair the reference's other names set aside, or a pair bound by its uuid only (an `LNode`'s `lnUuid`, `followsOnly`). A reference naming its IED by where it sits (`iedName="@"`, or none for an `FCDA`) reads that IED from `parent`. The commit binds a reference created by names only to an element the same transaction creates: write the uuids this answers with the names. Inside a transaction the staged writes answer.

`resolveTuples` (`doc.query.reference.resolveTuples`) answers many references at once, one answer per reference in input order, their reads shared: each target tag of every reference's pairs read once, the parents in one read, the elements above the targets and the parents in one `findAncestorsOfEach` (a read per level), whatever the number of references. A caller creating many references by names (an instantiation writing its inputs) resolves them in one call.

```ts
reference.query.resolveTuples(
  query: Scl.Query | Scl.Transaction,
  params: ResolveTuplesParams, // { references: readonly TupleToResolve[] }
): Promise<ResolvedTuplePair[][]>
```

---

## findRefsPointingTo

Finds all REF records that reference a target element by UUID, optionally resolving each to a container ancestor. The
uuid references of both registries are covered: the uuid pairs (`UUID_REFERENCE_PAIRS`) and the tuple references naming
an IED-section element by a uuid beside their names (`TUPLE_REFERENCE_PAIRS`): for a logical node, the `FCDA`,
`ExtRef`, `ClientLN`, `IEDName` and bound `LNode` naming it by `lnUuid`; for an access point, the `ConnectedAP`,
`ServerAt`, `KDC` and `IEDName` naming it by `apUuid`; for a control block, the `ExtRef` (`srcCBUuid`) and the
`GSE` / `SMV` (`cbUuid`) naming it.

```ts
reference.query.findRefsPointingTo(
  query: Scl.Query,
  params: {
    target: Scl.Ref<Scl.ElementsOf>
    containerTagName?: Scl.ElementsOf
  },
): Promise<ResolvedReference[]>
```

```ts
type ResolvedReference = {
	ref: Scl.TrackedRecord<Scl.ElementsOf> // the REF record itself
	container: Scl.TrackedRecord<Scl.ElementsOf> | undefined // nearest ancestor of containerTagName
}
```

```ts
// Find all FunctionCatRefs pointing to a Function
const refs = await reference.query.findRefsPointingTo(query, {
	target: { tagName: 'Function', id: 'func-1' },
	containerTagName: 'FunctionCategory',
})
// -> [{ ref: <FunctionCatRef>, container: <FunctionCategory "MMS CLIENTS"> }, ...]

// Find all refs pointing to a target (without container filtering)
const refs = await reference.query.findRefsPointingTo(query, {
	target: { tagName: 'AllocationRole', id: 'ar-1' },
})
// -> [{ ref: <AllocationRoleRef>, container: undefined }, ...]
```

The function:

1. Reads the target's `uuid` attribute
2. Uses `UUID_REFERENCE_PAIRS` and `TUPLE_REFERENCE_PAIRS` to find which REF elements can point to that tag name
3. Queries the DB for REF records whose uuid attribute matches
4. Optionally resolves each REF to its nearest ancestor of `containerTagName`

::: info UUID discovery is path-independent
Discovery keys on the target's **uuid**, regardless of whether the ref's textual path is resolvable. So a ref whose path can't be rebuilt into a stable name (e.g. `VariableApplyTo`, whose `element` may be an XPath — `resolution: 'unsupported'`) is still found by its uuid. This is what lets the lifecycle verbs discover the cross-cutting [satellites](./update#satellites) that apply to an element.

A `Variable` may apply to **any** SCL element, so `VariableApplyTo`'s target set in `UUID_REFERENCE_PAIRS` is the full element set — `findRefsPointingTo` finds a `Variable` pointing at any target tag, not a hand-picked subset.
:::

### Logical node targets

For an `LN` / `LN0` target the result also lists the `DOS` / `SDS` / `DAS` it implements by default: they carry no `mappedLnUuid`, but follow it through the `LNode` mapped to it (by `lnUuid` or by identity) or through a parent `DOS` / `SDS` whose own pair names it. Records with their own pair are found by their uuid as any reference. See [`resolveMappedData`](#resolvemappeddata).

### Type-id targets

`findRefsPointingTo` also resolves **DataTypeTemplates type references**, which are addressed by `id` (not `uuid`). When `target.tagName` is `LNodeType`, `DOType`, `DAType` or `EnumType`, it consults `TYPE_ID_REFERENCE_PAIRS` instead and returns the `lnType` / `type` referrers (`LN`, `LN0`, `LNode`, `DO`, `SDO`, `DA`, `BDA`) pointing at that type id.

```ts
// Find every instance/child referencing an LNodeType by id
const refs = await reference.query.findRefsPointingTo(query, {
	target: { tagName: 'LNodeType', id: 'CSWI_Type' },
})
// -> [{ ref: <LNode lnType="CSWI_Type"> }, { ref: <LN lnType="CSWI_Type"> }, ...]
```

---

## getProvenance

Returns every source-file reference (`SclFileReference`) in the document, each resolved to the element that carries it. A source-file reference records which template file (and version) an element was instantiated from, or which files the document was created from — the cross-file counterpart of the in-document references above.

```ts
const entries = await reference.query.getProvenance(query)
// -> [{ fileType: 'FSD', fileUuid: 'fsd-uuid', version: '2', revision: '1',
//      anchor: { kind: 'function', ref: { tagName: 'Function', id: 'func-1' } } }, ...]
```

Each entry exposes `fileType`, `fileUuid`, `fileName`, `version`, `revision`, and the `anchor` (its `kind` plus the `ref` of the carrying element).

| Anchor kind   | Carried by                                        | Meaning                              |
| ------------- | ------------------------------------------------- | ------------------------------------ |
| `function`    | `FunctionSclRef` under `Function` / `SubFunction` | function instantiated from an FSD    |
| `application` | `ApplicationSclRef` under `Application`           | application instantiated from an ASD |
| `ied`         | `IEDSourceFiles` under `IED`                      | IED imported from an ICD / IID       |
| `document`    | `SourceFiles` under `Header`                      | files used to create this document   |

The anchor is the nearest ancestor of the reference whose tag matches one of these kinds, so it is robust to intermediate `Private` wrappers.

## findOwnProvenance

Returns the source-file references an element records for itself — the file a function or an application was placed from: each `SclFileReference` below the element whose nearest anchor (above) is the element, with the wrapper holding it (`FunctionSclRef`, `ApplicationSclRef`). The references of the elements it holds that are anchors of their own — a subfunction placed from a function file, a function inside an application — are theirs. One read of the element's tree.

```ts
reference.query.findOwnProvenance(
  reader: Scl.Query | Scl.Transaction,
  params: { element: AnyRefOrRecord },
): Promise<{ wrapper: AnyTreeRecord; reference: AnyTreeRecord }[]>
```

---

## Transaction methods

Access via `tx.reference` inside a `doc.transaction()` callback.

### `setMappedData`

States which data implements a `DOS` / `SDS` / `DAS` and returns what was stored. The writer gives the intent; scl decides the attributes.

```ts
tx.reference.setMappedData(params: {
  reference: Scl.Ref<'DOS' | 'SDS' | 'DAS'>
  implementation?: { ln: Scl.Ref<'LN' | 'LN0'>; dataPath: readonly string[] } // omit: follow the default
}): Promise<{ kind: 'stored' | 'default' | 'inexpressible' }>
```

```ts
await tx.reference.setMappedData({
	reference: { tagName: 'DOS', id: 'dos-mod' },
	implementation: { ln: { tagName: 'LN', id: 'ptoc1' }, dataPath: ['Health'] },
})
// -> { kind: 'stored' }: <DOS name="Mod" mappedDoName="Health" mappedLnUuid="ptoc1-uuid"/>
```

- `default`: the implementation is the record's default (or none was given); the record carries neither attribute.
- `inexpressible`: the schema has no value for that path on this record (an `SDS` standing for an attribute structure, a second sub data object level); nothing is written. Document the deviation on the `DAS` below, whose path can go down to any attribute.

### `writeProvenance`

`writeProvenance({ sourceQuery, target })` records the source file an element or the document was made from: an `SclFileReference` sourced from the source `Header` (`version`, `revision`, `uuid` → `fileUuid`) and the source document's file name with its extension (`fileName`, `P.ssd`). The lifecycle placements and updates write it. It returns `{ changed }` (`WriteProvenanceResult`): whether it changed what is recorded — `false` when the function/application records that file version already, as its only reference to that file, or when the IED or `Header` lists that file version already; removing a second function/application reference to the same file counts as a change.

- `target: { anchor: 'function' | 'application', root }` — the root's own `FunctionSclRef` / `ApplicationSclRef` naming the source file (the same `fileUuid`, or, for a source naming no uuid, the same `fileName` without uuid, held with or without the extension) is brought to the source's version in place; with none, one is added; a second one naming that file is removed. A reference the root records of another file is left.
- `target: { anchor: 'document', fileType }` — appended to `Header > SourceFiles`, unless the `Header` lists that file version already (same file, `version` and `revision`); refused with `TARGET_HEADER_MISSING` when the document has no `Header`.
- `target: { anchor: 'ied', root, fileType }` — `root` is an `Scl.Ref<'IED'>`. Ensures its `IEDSourceFiles` container and appends the source version unless already listed. Duplicate matching includes `fileType`, file identity (uuid, or name without uuid), `version` and `revision`. Earlier versions and other files stay in order; existing entries are never rewritten or collapsed. `fileType` comes from the explicit argument, not the source Header. The source document and target Header stay unchanged; an SSD/SCD reference does not make a specification IED implemented.

### `removeOwnProvenance`

`removeOwnProvenance({ element })` removes the source-file references the element records for itself ([`findOwnProvenance`](#findownprovenance)): the element is no longer what that file placed — an extract breaking the template link of the element it extracts. The references of the elements it holds are left.

### `applyTypeIdRemap`

Mechanically rewrites the type-id reference attributes (`lnType` / `type`) of the given records according to an `idRemap` (`old type id → new type id`). The registry of which attribute each tag carries comes from `TYPE_ID_REFERENCE_PAIRS`, so no SCL structure is hardcoded.

```ts
tx.reference.applyTypeIdRemap(params: {
  records: Scl.Ref<Scl.ElementsOf>[]
  idRemap: Map<string, string>
}): Promise<void>
```

This is the repointing step used by [`dataModel.importTypes`](./data-model#importtypes) after a fork (R3): once a type is cloned under a new id, the referrers that should follow the fork are remapped. It is reusable by any caller that has computed an `idRemap` — e.g. the merging editor when redirecting in-scope referrers onto a forked type.

```ts
await doc.transaction(async (tx) => {
	await tx.reference.applyTypeIdRemap({
		records: inScopeReferrerRefs,
		idRemap: new Map([['CSWI_Type', 'CSWI_Type_a1b2c3d4']]),
	})
})
```

---

### `applyUuidRemap`

Repoints the **uuid** reference attributes of freshly cloned elements onto their clones and recomputes the reference paths, in one pass. Takes the source→target `cloneMappings` a clone produced (`CloneMapping[]`); for each cloned element it rewrites every uuid-ref attribute (from `UUID_REFERENCE_PAIRS`) whose value matches a cloned source uuid to the target's uuid, then rebuilds the companion path. Optional `redirectMappings` name source elements that were not cloned because they map onto an element the target already holds: references to them are repointed to that element the same way. A cloned reference named by a tuple of attributes ([`TUPLE_REFERENCE_PAIRS`](#references-of-the-ied-section-named-by-their-attributes)) gets the uuid of the clone of what it names, or of the element a redirect maps it onto, and writes that element's names where they differ, `iedName="@"` included when that element is in another IED (a clone renamed afterwards is followed by its references, see below).

```ts
tx.reference.applyUuidRemap(params: {
  cloneMappings: CloneMapping<Config>[]
  redirectMappings?: { sourceUuid: string; target: Ref }[]
}): Promise<void>
```

Deep clone ([`transplant.deep`](./transplant)) is a **purely structural** copy — it does not rewire references; the caller owns rewiring. The lifecycle recipes ([`instantiate`](./instantiate) / [`extract`](./extract), FSD + ASD) call `applyUuidRemap` **once** over their accumulated clone mappings (function + categories + satellites), so a reference that crosses sub-clones — e.g. a `FunctionCatRef` on a cloned category pointing at the cloned function — resolves to its target. Run it after every clone is staged and before lineage stamping / provenance, which read the repointed refs.

This replaces the former `afterDeepClone` core hook (removed): that hook's per-element scan accumulated across the whole transaction and grew with clone size.

---

## Resolution strategies

All reference pairs are defined in `UUID_REFERENCE_PAIRS`. Each pair maps a REF element + path attribute to one or more target element types and a resolution strategy.

### `direct` -- 16 pairs

Path attribute value is an exact match against the target's computed path.

```xml
<FunctionRef function="TEMPLATE/V1/Protection" functionUuid="abc-123"/>
<!--          ^path attribute                   ^uuid attribute (resolved) -->
```

A `Terminal` (and a `NeutralPoint`) names its `ConnectivityNode` this way: `connectivityNode` is the node's full path, `cNodeUuid` its uuid. See [Attributes written from a path](#attributes-written-from-a-path) for the level names written next to it.

### `lnode` -- 7 pairs

Path to an LNode, optionally followed by `.DO[.SDO...][.DA[.BDA...]]` qualifiers.

```xml
<SourceRef source="TEMPLATE/V1/B1/PXCBR1.Pos.stVal" sourceLNodeUuid="def-456"/>
<!--                                    ^qualifier    ^uuid attribute -->
```

The qualifier chain can be arbitrarily deep (e.g. `MMXU1.PhV.phsA.cVal.mag.f` -- 5 levels).

### `ied-address` -- 2 pairs

Reference to the `ExtRef`/`ExtCtrl` implementing a `SourceRef`/`ControlRef` (`extRefAddr`, `extCtrlAddr`), read and written in three forms:

- the full path, `IED/LDevice/LN.intAddr` (`PIU/CB_Function/LCBO1.TrCmd.stVal`): written when the signal's `LNode` is mapped to no IED or to another one, or when the `ExtRef`'s logical node is held directly by an access point;
- the path inside the IED of the `LNode`, `LDevice/LN.intAddr` (`CB_Function/LCBO1.TrCmd.stVal`): written when the `ExtRef` sits in another logical node of that IED;
- the `intAddr` alone, or marked `@intAddr` when read, when the `ExtRef` sits in the LN implementing the `LNode` (`TrCmd.stVal`), read in the LN its `iedName`/`ldInst`/`prefix`/`lnClass`/`lnInst` name: the engine writes it unmarked.

An `ExtRef`/`ExtCtrl` without an `intAddr` has no address: none is written. The logical node the `LNode` is mapped to is read from its naming attributes (`iedName`/`ldInst`/`prefix`/`lnClass`/`lnInst`), which setting its `lnUuid` writes. The address follows the renames of the `ExtRef`'s own logical device and IED and the mapping changes of the signal's `LNode` (mapping, remapping or unmapping it rewrites the addresses of its signals, and removes one that can no longer be written). The naming of an `LNode` bound by `lnUuid` follows a rename of its logical node, of that node's logical device and of its IED, and the addresses of its signals are then written again: an `ExtRef` in the logical node it is mapped to keeps the bare `intAddr`.

[`tx.dataflow.link`](./dataflow#link) writes the address from the element it links to, in the form its place gives.

A value is kept in the form it is written in.

### `scoped-name` -- 1 pair

`functionalVariant` on `FunctionalVariantRef`: the bare name of a `FunctionalVariant` or `FunctionalSubVariant`, which is unique among the variants of its Application. It is looked up among the variants of the Application holding the reference, at any depth: directly in the Application, in a `FunctionalVariantGroup`, below another variant. A name may hold a `/` (`P21/01`): it is never read as a path.

```xml
<Application name="CB_App">
	<FunctionRole name="Operator">
		<FunctionalVariantRef functionalVariant="AIS TPO" functionalVariantUuid="42ca…" update="remove"/>
		<FunctionRoleContent/>
	</FunctionRole>
	<FunctionalVariantGroup name="CB subtype">
		<FunctionalVariant name="AIS TPO" uuid="42ca…"/>
	</FunctionalVariantGroup>
</Application>
```

Renaming the variant writes its new name on the references naming it by uuid; renaming the Application, a group or anything above leaves the names untouched. A reference created with its uuid only gets the variant's name. On import, the full path an earlier version wrote (`S1/CB_App/CB subtype/AIS TPO`) still resolves and is written again as the name, also next to its uuid. A reference outside an Application (in a `FunctionRef` of an `AllocationRole`) has no Application to read its name in: its uuid still resolves and writes the variant's name (a different name is reported as `incoherent-reference`), a name alone is left unresolved, without a diagnostic.

### `ancestor-name` -- 4 pairs

`resourceName` on `SourceRef`, `ControlRef`, `SubscriberLNode`, `ControllingLNode`: the bare name of a `ProcessResource`, looked up in the referrer's ancestors, nearest first. A homonym higher up is not reached while a nearer one exists; renaming an ancestor leaves the name untouched.

```xml
<Function name="F1">
	<ProcessResources><ProcessResource name="PR1" uuid="pr-1"/></ProcessResources>
	<LNode lnClass="PTRC" lnInst="1">
		<LNodeInputs><SourceRef input="Trip" resourceName="PR1" resourceUuid="pr-1"/></LNodeInputs>
	</LNode>
</Function>
```

On import, the full path an earlier version wrote (`S1/F1/PR1`) still resolves and is written again as the name.

### `behavior-description` -- 4 pairs

`InputVar` / `OutputVar` references, local to the parent of their `BehaviorDescription` (see [buildReferencePath](#buildreferencepath)).

### `unsupported`

Path format requires context not available during streaming. These pairs are recognized but not resolvable at runtime.

### References of the IED section named by their attributes

Some references of the IED section name their target by several attributes (a tuple) beside one uuid attribute, instead of one path. They are listed in `TUPLE_REFERENCE_PAIRS`:

| Referrer                             | uuid                           | Target                                                 | Named by                                                                                                                |
| ------------------------------------ | ------------------------------ | ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| `ConnectedAP`, `KDC`                 | `apUuid`                       | `AccessPoint`                                          | `iedName`, `apName`                                                                                                     |
| `ServerAt`                           | `apUuid`                       | `AccessPoint`                                          | the IED it sits in, `apName`                                                                                            |
| `ClientLN`, `Association`, `ExtCtrl` | `lnUuid`                       | `LN` / `LN0`                                           | `iedName`, `ldInst`, `prefix`, `lnClass`, `lnInst`, reached through `apRef` (`via`)                                     |
| `ExtRef`                             | `lnUuid`                       | `LN` / `LN0`                                           | `iedName`, `ldInst`, `prefix`, `lnClass`, `lnInst`                                                                      |
| `ExtRef`                             | `srcCBUuid`                    | `GSEControl` / `SampledValueControl` / `ReportControl` | `iedName`, `srcLDInst`, `srcPrefix`, `srcLNClass`, `srcLNInst`, `srcCBName`                                             |
| `FCDA`                               | `lnUuid`                       | `LN` / `LN0`                                           | the IED it sits in, `ldInst`, `prefix`, `lnClass`, `lnInst`                                                             |
| `GSE`, `SMV`                         | `cbUuid`                       | `GSEControl` / `SampledValueControl`                   | the `iedName` of its `ConnectedAP`, `ldInst`, `cbName`                                                                  |
| `IEDName`                            | `apUuid` / `ldUuid` / `lnUuid` | `AccessPoint` / `LDevice` / `LN` / `LN0`               | its text (the IED), `apRef` / `ldInst` / `ldInst`, `prefix`, `lnClass`, `lnInst` — the most precise one that is written |
| `LNode`                              | `lnUuid`                       | `LN` / `LN0`                                           | `iedName`, `ldInst`, `prefix`, `lnClass`, `lnInst` (follows only, see below)                                            |

A name the referrer leaves out takes its schema value. An `ExtRef` / `ExtCtrl` writing `iedName="@"` names the IED it sits in. An `ExtRef` naming a control block without its logical device names the one of the data it subscribes to (`ldInst`); without its logical node, `LN0`, the only element holding GOOSE and sampled value control blocks. Control blocks of different kinds may share a name: an `ExtRef`'s `serviceType` (`GOOSE`, `SMV`, `Report`) says which one it names; `Poll` names none, so a `srcCBName` written beside it gets no `srcCBUuid` and does not follow a rename. An access point is not part of a data path: it is named apart (IED and access point name), and the paths of logical nodes do not change. The `ClientLN`, `Association` and `ExtCtrl` pairs name the access point their logical node is reached through beside the address (`via: { accessPoint: 'apRef' }`): no part of the address, so no uuid binds it. An access point renamed carries its name to every reference naming it by names alone (no uuid of the access point where the pair applies): the `apName` of a `ConnectedAP`, a `KDC` and a `ServerAt`, the `apRef` of an `IEDName`, a `ClientLN`, an `Association` and an `ExtCtrl`, within the IED they name; when the names cannot tell the access point from another (see [Automatic coherence](#automatic-coherence-record-hooks)), the references keep the old name and are listed in `notFollowed` of the commit preview (`tx.cleanUp.commitPrune()`, with the reason), and a referrer in an IED with the `fix` right is left and listed in `kept`.

A reference created with its uuid and without the names of its target gets them in the same transaction (an `ExtRef` created with `srcCBUuid` only gets `iedName`, `srcLDInst`, `srcCBName`, and `srcPrefix` / `srcLNClass` / `srcLNInst` when the control block is in a logical node other than the LN0; an `IEDName` created with `apUuid` only gets its text and `apRef`); a target created with a uuid (an access point, a logical device, a logical node, a control block) gives its names to the references already naming it by that uuid, at the commit of the transaction. The names written are those of the target as the transaction leaves it, and the uuid wins: a name the caller set on such a reference in the same transaction is rewritten; a target whose uuid the transaction changed after creating it writes its names to the references naming its final uuid, and the references naming the discarded uuid keep theirs. A plain read between the creation and the commit still sees the former names; the `MinRequestedSCDFile` entry of content added under a `ConnectedAP` naming an access point by uuid lands on the IED holding that access point, whatever its `iedName` reads. These cases arise only from a sequence of raw transaction writes; the IED export (`extract.ied`), which restores the source's uuids after creating its copies, writes the same names as before. Only a name that differs is written.

The commit keeps the uuid and the names of every such reference in agreement, whatever order the transaction wrote them in:

| The transaction                                                           | the commit                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| creates a reference by its names only                                     | writes the uuid of the one element its names name only when the transaction creates that element too (an `FCDA` added before the logical node it names included); a reference created by names naming an element that was there before is left without a uuid: write that uuid with the names (`query.reference.resolveTuple`)                                                                                                                                                                                                                                                                                                                         |
| edits the names of a reference that has no uuid                           | writes the uuid of the one element its names name; none when they name nothing or several                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| creates or renames an element a reference with no uuid names by its names | writes that element's uuid on the reference                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| sets a reference's uuid (with its names or without)                       | writes its names from the element the uuid names: the uuid wins                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| edits a reference's names, not its uuid                                   | keeps the uuid when the names still name its element, else writes the uuid the names give; names naming nothing or several refuse the commit (`REFERENCE_NAMES_UNRESOLVED`, the uuid is never dropped by an edit); removing every name of the pair unbinds it, the uuid going with them (an `IEDName` losing its device or logical node names stays bound to its access point, its `apRef` and `apUuid` kept: never to the bare IED); a name the schema requires (an `IEDName`'s `apRef`) removed is written again from the uuid (an input switched to polling, `serviceType="Poll"`, drops its control block names with it, or the commit is refused) |

What a reference names is read from every attribute saying so: its names, the one standing in for a part it leaves out (an `ExtRef`'s `ldInst` for its control block's device when it writes no `srcLDInst`), the one choosing the kind of target (`serviceType`), and for a `GSE` / `SMV` its `ConnectedAP`'s `iedName`: a connection moved to another IED (by its names or by its uuid) has the addresses it holds checked against the IED it names now: one naming no control block there refuses the move. A reference the transaction did not write takes a uuid only from an element the transaction created, renamed or moved (or one in it), and only when its names come to name that element: names that named it before the transaction (its access point renamed, its own IED renamed under a reference naming that IED by where it sits, its device moved to another access point) leave it as it is. A uuid whose names the transaction did not change is kept, even when another element comes to share its names (a report named like the GOOSE an input names, the input naming no service); a uuid naming no tuple target of the document (a template's uuid, an element of another kind) is left as written. An `LNode`'s binding is never filled from its names (`followsOnly`). A pair its reference's other names set aside (an `IEDName`'s access point pair beside an `ldInst`) is left as it is: neither filled, followed nor checked.

`query.reference.resolveTuple({ reference, parent })` answers, for a reference about to be written (its tag, its attributes, its text for an `IEDName`) below `parent`, the element each of its pairs names by its names, read as the commit reads them: `[{ uuidAttribute, uuid, target }]`, one entry per pair naming exactly one element (none for a pair naming nothing, or several). A caller creating a reference by names writes those uuids with the names.

On import, such a reference written without its uuid gets the uuid of the element its names name in the file. A name naming nothing in the file (another device, in a file of one device), or naming several elements the reference cannot tell apart, is left as written, without a diagnostic. A logical node held directly by an access point (a client logical node) is not named this way yet: a `ClientLN` naming one is left as written. A reference written with its uuid and names naming another element, or none, gets its names written from the element its uuid names: the uuid wins, only the names that differ are written (as on a rename), and the import reports an `incoherent-reference` diagnostic per uuid that disagreed ([errors](../api/errors#import-diagnostics)). The names are written once for the whole reference, from every uuid it holds or was just given: an `ExtRef` whose `lnUuid` moves it to another logical device keeps naming its control block, and gets `srcLDInst` written when it had left it to `ldInst`. When no names can name every uuid and keep the other names (an `ExtRef` whose `lnUuid` and `srcCBUuid` name elements of two IEDs, which share one `iedName`; an `ExtRef` moved to another logical device whose control block names would move with it), the reference is left as written, with the diagnostic. A uuid naming an element the reference cannot point at is reported and left as written: an element of another tag (an `apUuid` naming a logical node), a control block of another kind than the `ExtRef`'s `serviceType` names, or an element of another IED than the one an `FCDA` or a `ServerAt` sits in, or than the one the `ConnectedAP` of a `GSE` / `SMV` names. A uuid naming no element of the file, and names that do not name a whole address (a logical node without its class), are left as written, without a diagnostic.

An `LNode` names the logical node implementing it this way, and the uuid wins as for every other tuple reference: its binding writes these names when its `lnUuid` is set (see `LNode` in [Automatic coherence](#automatic-coherence-record-hooks)), an `LNode` a transaction creates or binds with an `lnUuid` gets them at the commit, whatever names it was created with, and an imported `LNode` whose uuid and names disagree (or whose names name no whole address, `iedName="None"`) gets them from the logical node its uuid names, reported (`incoherent-reference`). A logical node in vendor payload (a `Private`) implements no `LNode`: its uuid writes no names. Its names follow a rename of that logical node, of its logical device or of its IED, and a clone that clones the logical node with it (the clone's `lnUuid` names the copy). Its pair is marked `followsOnly`: an `LNode` bound by its names only never gets an `lnUuid`, on import or on create.

---

## Automatic coherence (record hooks)

Reference coherence is an invariant that `@dialecte/scl` maintains for you: the record-lifecycle hooks (`afterCreated`, `afterUpdated`, `beforeDelete`, `afterDelete`, `beforeCommit`) keep a reference's derived attributes in agreement with its stable identity as a side effect of every mutation. You set the stable half; dialecte derives the rest.

| On mutation of…                                                                                              | dialecte keeps in agreement                      | Rule                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| any reference                                                                                                | path attribute ↔ companion uuid                  | path written from the target on create (a reference created with its uuid only gets its path), rebuilt on target rename (written when it was missing), cleaned up on delete. A reference carrying several uuids (a `SourceRef` with its source LNode and its process resource) gets every path, on create and on update                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `DOS`/`SDS`/`DAS`                                                                                            | `mappedDoName` / `mappedDaName` ↔ `mappedLnUuid` | stored together or not at all: nothing when the record is implemented by its default, otherwise the path from the implementing logical node with that node's uuid (an absolute reference or a uuid alone is completed). A change to an `LNode` mapping or to a parent's mapping re-stores the records below it; one whose implementation became the default loses both attributes. A path the schema cannot hold is left as written                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `SourceRef` / `ControlRef` / `ProcessEcho` / `LNodeDataRef`                                                  | path qualifier ↔ companion `*DoName`/`*DaName`   | editing a companion DO/DA name rebuilds the path qualifier (the companions are the data: the uuid wins, a path edited while its uuid names a target is written again from the companions)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `LNode`                                                                                                      | identity ↔ `lnUuid`                              | setting `lnUuid` stamps `iedName`/`ldInst`/`prefix`/`lnClass`/`lnInst` from the target `LN`, and an `LNode` created with an `lnUuid` (or bound to a logical node the transaction creates after the binding) gets them at the commit, the uuid winning over the names it was given; clearing it restores the specification identity from `LNodeSpecNaming`, its logical device included (`lnType` stays the specification type). Renaming the bound `LN`, its `LDevice` or its `IED` rewrites the naming (`LNodeSpecNaming` stays) and the addresses of the `LNode`'s signals. `templateUuid` is left untouched — it records the template the `LNode` was instantiated from, owned by the instantiate lifecycle, not by binding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| a target of an IED reference named by a tuple (`IED`, `AccessPoint`, `LDevice`, `LN` / `LN0`, control block) | the names its references wrote for it            | creating an `AccessPoint`, `LDevice`, `LN` / `LN0` or control block with a uuid writes its names on the references naming that uuid (creating an `IED` writes nothing), and a reference created with a uuid takes the names of its target (an `LNode` at the commit). Renaming it, or an element above it, rewrites the names of the references pointing at it (or below it) by uuid: `ConnectedAP` `iedName` / `apName`, `ExtRef` `iedName` / `ldInst` / `lnInst` / `srcCBName`..., `FCDA`, `GSE` / `SMV`, an `IEDName`'s text, an `LNode` bound by `lnUuid`. A reference naming the renamed element by names alone, with no uuid of it, follows by its names: an IED's rename every reference naming the IED (`iedName`, an `IEDName`'s text, an `LNodeSpecNaming`'s `sIedName` for a specification IED), an access point's the `apName` / `apRef` naming it, a control block's or a logical device's the `cbName` / `ldInst` of a `GSE` / `SMV`, within the IED it names (the commit then gives it its uuid). The names cannot tell the renamed element from another, and nothing follows by name, when another element of its scope (the document for an IED, its IED for an access point or a logical device, its logical node for a control block) holds the old value at the rename or held it earlier in the transaction, or holds the new value at the rename; a reference naming the IED beside the renamed element is also left while another IED holds that IED's name, unless it names its IED by where it sits (`ServerAt`, `iedName="@"`). The references left keep the old name. `commitPrune().notFollowed` compares each by-name reference a rename touched as it named before the transaction (or at its creation, or at the caller's last write of it) and as it names at the end: one naming the same element is quiet, one naming another element, none or several is listed, its reason the end state of the first part that differs (`<part>-held-by-another`, `-held-by-none`, `-shared`); a reference whose follow the commit's guard would hold back is in `commitPrune().fixedKept` instead. Only a name that differs is written: a name the target leaves out (no prefix) is removed, a part left to its schema value or to another of its attributes (`srcLDInst` left to `ldInst`) stays left out, `iedName="@"` stays |
| `DataSet`                                                                                                    | the `datSet` of its control blocks               | renaming it rewrites the `datSet` of the control blocks of its logical node that publish it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |

### A path reference's uuid and path, both ways

A reference naming its target by a path and a uuid (every pair of `UUID_REFERENCE_PAIRS` but the mapped names `DOS` /
`SDS` / `DAS` and the XPath `VariableApplyTo`) keeps them in agreement whatever the caller edits:

| The caller                                                                  | dialecte                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| creates a reference by its path only, or edits the path of one with no uuid | at the commit, writes the uuid of the element the path names (resolved as on import, the path written in its standard form with what it writes from it); nothing when it names nothing                                                                                                                                                                                                                                                                                                                                                                                                          |
| creates or renames an element a reference with no uuid names by its path    | at the commit, writes that element's uuid on the reference                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| changes a reference's uuid                                                  | writes its path from the element the uuid names, as before                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| edits the path of a reference holding a uuid                                | at the commit, writes the uuid of the element the path names (resolved as on import, so one the transaction creates after the edit is found), the path in its standard form; a path naming data after its logical node (`XCBR1.Pos.stVal`) gives the data names beside it, split by the logical node's type (an edit of those names made while the path edit waits for the commit gives way to the path); a path naming no element, several, data the type does not hold, or data after a logical node of no type refuses the commit (`REFERENCE_NAMES_UNRESOLVED`): an edit never drops a uuid |
| removes the path, the uuid kept                                             | a path the definition requires (`Terminal` and `NeutralPoint` `connectivityNode`) is written again from the uuid; any other path's removal unbinds the reference, the uuid and the data names beside it going with it                                                                                                                                                                                                                                                                                                                                                                           |

The commit also refuses (`REFERENCE_INCOHERENT`) a uuid reference the transaction writes (creates holding its uuid, gives a uuid, or whose data names it changes) that cannot be named coherently: an LNode uuid held without the data object the registry requires beside it (`sourceDoName`, `controlledDoName`, `doName`), a behaviour variable holding its data and its input or output at once, or a behaviour variable naming an element its local path cannot reach (only what sits at or below the level holding its `BehaviorDescription`). A copy carrying such a stored reference is refused too. Separately, a path reference whose uuid the transaction changes to one naming no element of the document is refused (`uuid-unresolved`); a reference created with such a uuid commits, as a copy from another document keeps that document's uuids by design, and a reference named by a tuple (`ExtRef`, `FCDA`, ...) is not checked. A rename, a move or a delete only rewrites or clears paths and is never refused for them.

A reference whose uuid names an element never keeps a path naming another one: when that element gives it no path (out of the reach of a path read from its own place, or with no address of its own), the path it held is removed (a path the definition requires is kept, and a mapped data name is never removed by this rule), on an update, on a copy and on a remap alike; a behaviour variable left so is then refused as out of reach, unless the transaction moves it into reach, where it gets its local path. A move rewrites the local paths of the behaviour variables it carries (`SF1/XCBR1.Pos.stVal` from a Function becomes `XCBR1.Pos.stVal` from SF1). `resolveReferencePath` reads a behaviour variable's `dataName` as the import does: the data alone below an LNode, the path down to the LNode then the data below any other level.

Until the commit, an edited path and the uuid beside it may disagree: a read in the same transaction still follows the
uuid the reference held. A reference naming the grounded node by its path never gets a uuid: no file holds that node. A path several elements hold names none of them, on import as at the commit.

To unbind a reference whose path is required, remove the reference (removing its uuid alone lets the commit find it
again from the path).

### Attributes written from a path

Some attributes are written from a path every time that path is, and never given by a caller (`DERIVED_REFERENCE_ATTRIBUTES`):

- a `Terminal` or a `NeutralPoint` lists, next to `connectivityNode`, the names of the levels holding its node: `processName` (nested processes joined with `/`), `lineName`, or `substationName`, `voltageLevelName` and `bayName`, then `cNodeName`. A level the node is not in is left out (a node in a `Line` gets `lineName`, never `bayName`). A `Terminal`'s `substationName` must name a substation at the root of the document (the schema checks it against the names of the root elements): a terminal whose node is in a substation inside a `Process` gets no `substationName` (its `processName`, `voltageLevelName` and `bayName` are written, and its `connectivityNode` still names the substation); a `NeutralPoint` there keeps it;
- a `ConnectivityNode` holds its own path in `pathName`.

```xml
<Bay name="B1">
	<ConductingEquipment name="QA1" type="CBR">
		<Terminal connectivityNode="S1/VL1/B1/L1" substationName="S1" voltageLevelName="VL1" bayName="B1" cNodeName="L1" cNodeUuid="9839…"/>
	</ConductingEquipment>
	<ConnectivityNode name="L1" pathName="S1/VL1/B1/L1" uuid="9839…"/>
</Bay>
```

| On…                                                      | the terminals and the node                                                                                    |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| a terminal created with its `cNodeUuid`                  | get `connectivityNode` and the level names of that node; names given for another node are replaced or removed |
| a node created                                           | gets its `pathName`; the terminals already carrying its uuid get their path and names                         |
| a rename of the node or of a level above it              | the node's `pathName` and the path and names of its terminals follow                                          |
| a terminal pointed at another node (`cNodeUuid` changed) | its path and names follow that node; a level name edited by hand is written again from the node               |
| a node deleted (or a level holding it)                   | the terminals connected to it are deleted, the equipment stays: an equipment that is not connected has none   |

A reference a delete removes goes with everything it holds: a terminal deleted with its node takes its `Text` and its `Private` (a vendor's elements included), a `FunctionRef` deleted with its function takes its `SignalRole` and the signal references in it. Those records leave the store, not only the exported file, so a query no longer returns them; the same holds for a reference the commit deletes while it removes an emptied container. A kept reference inside a removed one (a `SourceRef` in a terminal's `Private`) goes with it instead of being cleared. The commit refuses (`CHILD_LEFT_BEHIND`, [errors](../api/errors)) a transaction that deletes a record and leaves one of its children in the store.

The references between IEDs follow the same delete when they name what goes by its uuid (`lnUuid`, `ldUuid`, `srcCBUuid`, `cbUuid`, `apUuid`):

| A reference naming by uuid what a delete removes                                        | becomes                                                                                                                                                                              |
| --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| a data set entry (`FCDA`) naming a logical node                                         | deleted; each report, GOOSE and sampled value control block sending its data set gets its `confRev` raised by one                                                                    |
| an input (`ExtRef`) with an internal address (`intAddr`) naming a logical node          | kept with its internal address, description, service and expected data (`pXxx`); every attribute naming its source and control block goes                                            |
| an input naming a control block (`srcCBUuid`) only                                      | kept with its data source; the attributes naming the control block (`srcLDInst`, `srcPrefix`, `srcLNClass`, `srcLNInst`, `srcCBName`, `srcCBUuid`) go                                |
| an output (`ExtCtrl`) with an internal address naming a logical node                    | kept with its internal address, description and expected data; every attribute naming its target goes                                                                                |
| an input or output with no internal address, its source going                           | deleted: it holds nothing of its own                                                                                                                                                 |
| a report client (`ClientLN`) naming a logical node                                      | deleted; the other clients keep their order (an indexed report's later clients take a lower instance number)                                                                         |
| a subscriber (`IEDName`) naming an access point, or of an IED deleted whole             | deleted                                                                                                                                                                              |
| a subscriber naming a logical device or logical node                                    | kept at the widest part still there: the logical node gone, its device's subscription (the node's attributes go); the device gone, its IED's (the device's and node's attributes go) |
| an association (`Association`) naming a logical node                                    | deleted                                                                                                                                                                              |
| a key server (`KDC`), a served access point (`ServerAt`) naming an access point         | deleted                                                                                                                                                                              |
| a connected access point (`ConnectedAP`), the address of a control block (`GSE`, `SMV`) | deleted, with its address data                                                                                                                                                       |

A reference naming its target by names only, with no uuid, is left as written. An `LNode` bound to a deleted logical node is released by the commit, as before.

The lifecycle verbs follow from it: an extracted bay-typical names its nodes under the `TEMPLATE` scaffolding, and a terminal on a node outside the extracted scope is removed; an instantiated or updated one names the nodes placed with it, under the project's levels. A template's paths and level names are never copied onto an instance.

**Every `LNode` carries its `LNodeSpecNaming`** (in its `eIEC61850-6-100` `Private`), the naming it was specified with, kept while an IED identity is stamped on the `LNode`:

- an `LNode` a transaction creates keeps the one it was given, by a copy or by the caller; otherwise, when the transaction's work is done (`beforeCommit`), it gets one from its own naming: `sLdInst`, `sPrefix`, `sLnClass`, `sLnInst` while no IED is assigned; once one is (`iedName` set and not `None`), only `sPrefix`, `sLnClass`, `sLnInst`, the IED and LD names being the implementation's;
- setting `lnUuid` on an `LNode` that has none gives it one from the naming it has before the identity is stamped;
- on import, an `LNode` without one gets one by the same rule, bound to a specification IED included: specified on the specification IED holding the logical node its `lnUuid` names (its logical node part that logical node's, as at the commit), else on the one its `iedName` names (held by no real IED). An IED is a specification IED when no ICD or IID is among its own source files, so a file whose IEDs list none (an older SCD) imports its bound LNodes specified on them; the import does not know its file's extension, so the IED of an ICD file reads that way too. When it is bound to a real IED the import reports a `derived-specification-naming` diagnostic ([errors](../api/errors#import-diagnostics)).

A behaviour variable names one target: its data (`dataName`, or `lnodeUuid` with `doName` / `daName`) or its input or output (`inputName` / `inputUuid`, `outputName` / `outputUuid`), never both. Some tools write, beside the input or output, the `lnodeUuid` of the LNode holding it, with no data object: it repeats what the input or output names. On import such a variable is kept as read, no `dataName` written from that `lnodeUuid`, and reported (`redundant-lnode-uuid`, information); when a transaction writes it (a copy, an instantiate, a merge, an edit), the commit drops that `lnodeUuid` and a `dataName` naming that LNode alone, and `commitPrune` lists it in `normalised`. Any other variable holding both is reported on import (`exclusive-reference-groups`) and refused at the commit (`groups-together`).

On import, a reference naming an LNode's data by path (a `SourceRef`, `ControlRef`, `ProcessEcho`, `LNodeDataRef`, an `InputVar` / `OutputVar` `dataName`) gets its data names written beside the uuid: the data path (`S1/F1/PTRC1.PhV.phsA.cVal.mag.f`) is split between the data object (`PhV.phsA`) and the data attribute (`cVal.mag.f`) against the data model of the logical node type the LNode names (`lnType`), and written as `sourceDoName` / `sourceDaName` (`controlledDoName`, `doName` / `daName`). A companion already there (an empty one counts as absent) is kept; a data attribute name there without the data object gets the data object when the split agrees with it. A reference that also carries the LNode's uuid, its path naming the same LNode, gets its data names the same way. A reference whose data object cannot be written (the LNode names no type, the file lacks the type or a name below it, the path stops on the logical node or reaches a data attribute where only a data object is held) is left as read (without the uuid when the file gave none), and the import reports a `data-path-not-split` diagnostic. A behaviour variable's `dataName` is local to the level above its `BehaviorDescription`: the data alone below an LNode (`Op.general`), the path down to the LNode first below any other level (`SF1/XCBR1.Pos.stVal` from a Function). A behaviour variable naming data and its input or output at once (the two groups are never set together) is reported with an `exclusive-reference-groups` diagnostic; each group is still read as written.

On import, a reference that carries its uuid and no path (a file written by a tool that sets the uuid only) gets its path once the whole file is stored, built like on create; a uuid that names no element of the file, an element the reference cannot point at, or an element out of its behaviour's reach (or its behaviour's own element, no data object named) leaves the reference without a path, reported (`unwritten-reference-path`, with its `reason`). A reference whose path names another element than its uuid (or none) is written again from the element the uuid names (kept as read, with an `unwritten-reference-path` diagnostic, when no path can be written from it) and the data names it holds (the data its path named, on another element, is not carried over), with an `incoherent-reference` diagnostic naming both elements. The attributes written from a path are completed the same way; a value the file gave that disagrees with the path is rewritten, with an `incoherent-path-names` diagnostic. A terminal naming the predefined `grounded` node, which a file need not declare, is kept without a uuid and without a diagnostic ([errors](../api/errors#import-diagnostics)).

Because these run as hooks, a tool never has to compute the derived half — setting the uuid, the companion names or `lnUuid` is enough, and the matching path, short name or identity is filled in the same transaction.

::: info Idempotent
Each rule is a no-op when the record is already coherent, so re-applying the same intent (e.g. writing both halves at once) produces the same document.
:::

---

## Exported constants

The `reference` module re-exports its internal lookup tables and types for advanced use cases (custom hooks, validation, tooling).

```ts
import {
	RESOLUTION_TYPE,
	UUID_REFERENCE_PAIRS,
	TUPLE_REFERENCE_PAIRS,
	RESOLUTION_TARGET_REFS,
	RESOLVABLE_RESOLUTIONS,
	PAIRS_BY_REF,
	ALL_REF_UUID_ATTRIBUTES,
	REF_ENTRIES_BY_TARGET,
	DERIVED_REFERENCE_ATTRIBUTES,
	DERIVED_ATTRIBUTES_BY_TAG,
	KEEP_ON_ORPHAN_REFS,
	PATH_EXTRACTION_CONFIG,
	PATH_CONTRIBUTING_ATTRIBUTES,
} from '@dialecte/scl/v2019C1'
```

| Constant                       | Description                                                                |
| ------------------------------ | -------------------------------------------------------------------------- |
| `RESOLUTION_TYPE`              | Enum-like object of strategy keys (`direct`, `lnode`, etc.)                |
| `UUID_REFERENCE_PAIRS`         | All REF element + path attribute -> target + strategy pairs                |
| `TUPLE_REFERENCE_PAIRS`        | IED-section references named by several attributes beside one uuid         |
| `RESOLUTION_TARGET_REFS`       | Derived: target tag names that can be referenced                           |
| `RESOLVABLE_RESOLUTIONS`       | Derived: pairs whose strategy is not `unsupported`                         |
| `PAIRS_BY_REF`                 | Derived: pairs grouped by REF element tag name                             |
| `ALL_REF_UUID_ATTRIBUTES`      | Derived: all uuid attribute names across pairs                             |
| `REF_ENTRIES_BY_TARGET`        | Derived: per target tag, the references that can name it by uuid           |
| `DERIVED_REFERENCE_ATTRIBUTES` | Attributes written from a path, per element tag (terminal level names, …)  |
| `DERIVED_ATTRIBUTES_BY_TAG`    | Derived: `DERIVED_REFERENCE_ATTRIBUTES` as a map by tag name               |
| `KEEP_ON_ORPHAN_REFS`          | Rules for which attributes to preserve when a REF becomes orphaned         |
| `PATH_EXTRACTION_CONFIG`       | Per-element strategy for building path segments (`name`, `lnClass`, etc.)  |
| `PATH_CONTRIBUTING_ATTRIBUTES` | Attribute names that affect path segments (derived from extraction config) |

---

## Typical workflows

### Reparenting: update all REFs pointing to a moved element

```ts
import { reference } from '@dialecte/scl/v2019C1'

await doc.transaction(async (tx) => {
	// Move Function to new Bay
	await tx.moveElement(functionRef, newBayRef)

	// Find all REF records pointing to this Function
	const refs = await reference.query.findRefsPointingTo(tx, { target: functionRef })

	// Rebuild each REF's path attribute to reflect the new location
	for (const { ref } of refs) {
		const newPath = await reference.query.buildReferencePath(tx, {
			reference: ref,
			target: functionRef,
		})
		if (newPath) {
			const pathAttr = ref.attributes.find((attribute) => attribute.name === 'function')?.name
			if (pathAttr) await tx.update(ref, { name: pathAttr, value: newPath })
		}
	}
})
```

### Extraction: collect all FunctionCategory IDs referencing a Function tree

```ts
import { reference } from '@dialecte/scl/v2019C1'

const refs = await reference.query.findRefsPointingTo(sourceQuery, {
	target: functionRef,
	containerTagName: 'FunctionCategory',
})

const categoryIds = new Set<string>()
for (const { container } of refs) {
	if (container) categoryIds.add(container.id)
}
```

### Resolving a SourceRef to its LNode target + DO/DA qualifier

```ts
const result = await reference.query.resolveReferencePath(query, sourceRefRecord, 'source')
if (result) {
	console.log(result.record.tagName) // "LNode"
	console.log(result.qualifier) // "Pos.stVal"
}
```
