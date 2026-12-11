# Reference extension documentation

## Query API

Five functions, two concerns: building paths (write side) and resolving them (read side), plus one reverse-lookup.

### Symmetry

```
buildElementPath    ↔  resolveElementPath    (element ↔ canonical path string)
buildRefPath        ↔  resolveRefPath         (REF attr value ↔ target record)
                       findRefsTo             (reverse: target → all REF records)
buildMappedLNodePath ↔ resolveMappedLNode     (mapped LNode ↔ implementing LN)
```

### When to use each

| Function                | Direction | Input                                | Output                                                   | Use when                                                              |
| ----------------------- | --------- | ------------------------------------ | -------------------------------------------------------- | --------------------------------------------------------------------- |
| `buildElementPath`      | write     | `ref`                                | `ElementPath` (path string + segment-to-element mapping) | computing the path _to_ an element from its ancestry                  |
| `buildElementPaths`     | write     | many refs                            | `ElementPath` or `null`, per input                       | the paths of many elements, one read per ancestor level               |
| `buildRefPath`          | write     | `reference` (REF element) + `target` | path value to store on the REF attribute                 | updating a REF element to point at a new target                       |
| `resolveElementPath`    | read      | raw path string                      | `TrackedRecord`                                          | inverse of `buildElementPath` — walk tree by path string              |
| `resolveRefPath`        | read      | REF record + path attribute name     | `{ record, qualifier }`                                  | inverse of `buildRefPath` — follow a REF to its target                |
| `resolveReferencePaths` | read      | many REF records + path attribute    | `{ record, qualifier }` or `undefined`, per input        | the targets of many REFs, their reads merged                          |
| `findRefsTo`            | reverse   | target ref                           | `ResolvedReference[]`                                    | find all REF records pointing to a given element                      |
| `buildMappedLNodePath`  | write     | mapped `LNode` attributes            | IED-section path string (or `null` when unmapped)        | computing the path to the IED `LN` that implements an `LNode`         |
| `resolveMappedLNode`    | read      | `LNode` record                       | `TrackedRecord` (`LN`/`LN0`)                             | resolving a mapped `LNode` to its implementing IED `LN`               |
| `readSpecNamings`       | read      | many `LNode` refs or records         | `LNodeSpecNaming` record or `undefined`, per input       | reading the specified naming of many `LNode`s in at most 2 or 3 reads |

### Name distinctions

- `buildElementPath` vs `buildRefPath` — element path is the canonical address of an element; ref path is the value stored on a REF attribute (which may include a qualifier, e.g. `.Pos.stVal`).
- `resolveRefPath` vs `resolveElementPath` — resolveRefPath follows a REF record's stored attribute; resolveElementPath walks the tree directly from a string.
- `findRefsTo` vs `resolveRefPath` — `resolveRefPath(ref)` gives you the target _of_ one ref; `findRefsTo(target)` gives you all refs _pointing at_ a target. Opposite direction.
- `resolvesTo(ref, target)` would be a predicate (`boolean`) — not this function.
- `resolveMappedLNode` vs `resolveElementPath` — a mapped `LNode` has no path attribute pointing to its `LN`; instead the implementing identity is spread across `iedName`/`ldInst`/`prefix`/`lnClass`/`lnInst`. `resolveMappedLNode` reads its `lnUuid`, else composes the IED-section path from those attributes. An LNode with `iedName="None"` and no `lnUuid` resolves to `undefined`; a valid `lnUuid` decides alone.

---

## XML Sample

```xml
<SCL>
  <Substation name="S1">
    <Voltage Level name="V1">
      <Bay name="B1">

        <!-- TARGET: Function is a target element -->
        <Function name="Protection" uuid="..." />

        <!-- TARGET: LNode is a target element -->
        <LNode iedName="PIU" ldInst="CB" lnClass="XCBR" lnInst="1" uuid="..." />

        <SubFunction name="Trip">
          <!-- REFERRER: FunctionRef has a path attr pointing to Function above -->
          <FunctionRef function="S1/V1/B1/Protection" />

          <!-- REFERRER: SourceRef has a path attr pointing to LNode above,
                         with a DO/DA qualifier (.Pos.stVal) -->
          <SourceRef source="S1/V1/B1/XCBR1.Pos.stVal" />
        </SubFunction>

      </Bay>
    </VoltageLevel>
  </Substation>
</SCL>
```

## Phase 1 — beforeImportRecord (one call per element, in document order)

The SAX parser streams elements one by one. For each element the hook receives the element as `record`, the current ancestor stack as `ancestry`, and the attributes the file gave it as `parsedAttributes`.

**When `<Function name="Protection">` arrives:**

`Function` is in `TARGET_ELEMENT_TYPES` (it's a target of `FunctionRef.function`).

```ts
buildElementPath({ record: Function, ancestry: [S1, V1, B1] })
// -> { path: "S1/V1/B1/Protection", segments: [{ segment: 'S1', separator: '/', ref: Substation }, ...] }

pathIndex.set('S1/V1/B1/Protection', '<uuid-of-Function>')
```

**When `<LNode iedName="PIU" ...>` arrives:**

`LNode` is also a target type.

```ts
buildElementPath
// -> { path: "S1/V1/B1/XCBR1", segments: [...] }   (prefix="" + lnClass="XCBR" + lnInst="1")

pathIndex.set('S1/V1/B1/XCBR1', '<uuid-of-LNode>')
```

When `<FunctionRef function="S1/V1/B1/Protection">` arrives:

`FunctionRef` is in `ELEMENTS_WITH_REFERENCES`. Its pair is `{ attribute: { path: 'function', uuid: 'functionUuid' }, resolution: 'direct' }`.

```ts
pathValue = "S1/V1/B1/Protection"
parseReferencePath({ resolution: "direct", pathAttribute: "function", pathValue })
  // → resolution = 'direct'
  // → { lookupKey: "S1/V1/B1/Protection" }

pendingResolutions.push({
  recordId: <id-of-FunctionRef>,
  uuidAttributeName: "functionUuid",
  lookupKey: "S1/V1/B1/Protection",
})
```

**When `<SourceRef source="S1/V1/B1/XCBR1.Pos.stVal">` arrives:**

Its pair: `{ attribute: { path: 'source', uuid: 'sourceLNodeUuid' }, resolution: 'lnode' }`.

```ts
pathValue = "S1/V1/B1/XCBR1.Pos.stVal"
parseReferencePath({ resolution: "lnode", pathAttribute: "source", pathValue })
  // → resolution = 'lnode' → parseLnodeSpecPath(...)
  // → strips ".Pos.stVal" from last segment
  // → { lookupKey: "S1/V1/B1/XCBR1", qualifier: "Pos.stVal" }

pendingResolutions.push({
  recordId: <id-of-SourceRef>,
  uuidAttributeName: "sourceLNodeUuid",
  lookupKey: "S1/V1/B1/XCBR1",
})
```

End of phase 1: all records are in IndexedDB unmodified, and we have:

```ts
pathIndex = {
  "S1/V1/B1/Protection", // → "<uuid-of-Function>"
  "S1/V1/B1/XCBR1",      // → "<uuid-of-LNode>"
  ...
}

pendingResolutions = [
  { recordId: FunctionRef-id, uuidAttributeName: "functionUuid", lookupKey: "S1/V1/B1/Protection" },
  { recordId: SourceRef-id, uuidAttributeName: "sourceLNodeUuid", lookupKey: "S1/V1/B1/XCBR1" },
]
```

## Phase 2 — afterImport (single call, after all records are stored)

No more streaming. Walk every pending resolution and hit the index:

```ts
'S1/V1/B1/Protection' // → found → uuid = "<uuid-of-Function>"
// → updates: [{ recordId: FunctionRef-id, attributes: [{ name: "functionUuid", value: "<uuid-of-Function>" }] }]

'S1/V1/B1/XCBR1' // → found → uuid = "<uuid-of-LNode>"
// → updates: [{ recordId: SourceRef-id,  attributes: [{ name: "sourceLNodeUuid", value: "<uuid-of-LNode>" }] }]
```

Bulk-write those attribute updates to IndexedDB. Clear `pathIndex` and `pendingResolutions`.

The reverse direction runs in the same pass: a reference that arrived with its uuid and no path was queued in phase 1
(`pendingPathFills`, with its own attributes and, for an `InputVar` / `OutputVar`, the path of its BehaviorDescription's
parent), and every target was indexed by uuid with its path (`targetsByUuid`). Phase 2 composes each missing path with
`composeReferencePath`, the same function `buildReferencePath` uses after reading the parts through a query, so an import
reads nothing back from the store. A uuid naming no element of the file is left alone.

A reference the file gives both a path and a uuid that name two different elements (or a path naming none) is written
again from the element the uuid names: the uuid wins, and the import reports an `incoherent-reference` diagnostic. The
attributes a reference writes from its target's path (a `Terminal`'s level names, see `DERIVED_REFERENCE_ATTRIBUTES`)
are composed from the indexed target's path in the same pass, and an element that writes attributes from its own path
(a `ConnectivityNode`'s `pathName`) gets them from its position. A value the file gave that disagrees is rewritten, with
an `incoherent-path-names` diagnostic. A `Terminal` naming the predefined `grounded` node, which a file need not declare,
is left without a uuid and without a diagnostic.

A reference naming an LNode's data by path (`SourceRef`, `ControlRef`, `ProcessEcho`, `LNodeDataRef`,
`InputVar` / `OutputVar`) gets its uuid and, beside it, the data names a data reference by uuid carries: the
data path is split between the data object and the data attribute against the data model of the
logical node type the LNode names. When the names cannot be written (no exact split, no data
object already there) the reference is left as read, without the uuid, and the import reports a
`data-path-not-split` diagnostic.

A signal role reference (`LNodeInputRef`, `LNodeOutputRef`, `LNodeDataRef`) is read from the function the
`FunctionRef` holding it names (a `Function`, `SubFunction`, `EqFunction` or `EqSubFunction`), that function
left out: `PTRC1.Trip`, `SF1/XCBR1.Oper`, with `.` before the signal. The keys are tried in order: the path below
that function as written, with its last `/` turned into `.`, the same two below the `Function` or `EqFunction` nearest above it
(the base an earlier version wrote from), then the path as written (the absolute form). A path resolved through
any key but the first is written again in the form above, also next to its uuid.
A former-form value naming an element outside that function resolves, by that order, to a same-named element inside it
when there is one (beside its uuid it is an `incoherent-reference`). A FunctionRef whose uuid names nothing but whose path names a function takes that function as the base. A FunctionRef whose uuid and path name no function gives no base: the
paths below it are written absolute and read as written.

---

Why two phases?
Because XML can reference elements that appear later in the file — a FunctionRef near the top could point to a Function near the bottom. If you tried to resolve immediately in phase 1, the target might not exist yet. Phase 1 collects everything; phase 2 resolves once all targets are guaranteed to be indexed.

## Resolution strategies

34 of 35 reference pairs are resolved. Each pair is assigned a `resolution` value in `UUID_REFERENCE_PAIRS`.

### `direct` — 16 pairs

The path attribute value is an exact match against a target element's computed path.

| Element                 | Path attribute        | Target                                           |
| ----------------------- | --------------------- | ------------------------------------------------ |
| AllocationRoleRef       | `allocationRole`      | AllocationRole                                   |
| BehaviorDescriptionRef  | `behaviorDescription` | BehaviorDescription                              |
| BehaviorReference       | `behaviorReference`   | BehaviorDescription                              |
| FunctionCategoryRef     | `functionCategory`    | FunctionCategory, SubCategory                    |
| FunctionCatRef          | `function`            | Function, SubFunction                            |
| FunctionRef             | `function`            | Function, SubFunction, EqFunction, EqSubFunction |
| LNodeInputRef           | `sourceRef`           | SourceRef                                        |
| LNodeOutputRef          | `controlRef`          | ControlRef                                       |
| NeutralPoint            | `connectivityNode`    | ConnectivityNode                                 |
| PowerSystemRelation     | `relation`            | ConductingEquipment, PowerTransformer, …         |
| PowerSystemRelationRef  | `powerSystemRelation` | PowerSystemRelation                              |
| ProcessResourceRef      | `processResource`     | ProcessResource                                  |
| ProjectProcessReference | `processReference`    | Process                                          |
| Resource                | `source`              | Substation, Bay, Function, LNode, …              |
| Terminal                | `connectivityNode`    | ConnectivityNode                                 |
| VariableRef             | `variable`            | Variable                                         |

**Example:** `FunctionRef.function="S1/V1/Protection"` → index lookup `"S1/V1/Protection"` → populates `functionUuid`.

### `scoped-name` — 1 pair

`functionalVariant` on FunctionalVariantRef: the bare name of a FunctionalVariant or FunctionalSubVariant, unique among
the variants of the Application holding the reference (the pair's `nameScope`), at any depth (in a
FunctionalVariantGroup, below another variant). `parseScopedNamePath` yields the key `scopedNameKey` builds from the
Application's path and the name (joined by a line feed, so a name holding a `/` never reads as a path); the import index
keys every variant the same way. A value starting with the Application's path (the full path an earlier version wrote)
is tried next and written again as the name once resolved. Without an Application above the reference, the name is not
read (its uuid still is).

### `ancestor-name` — 4 pairs

`resourceName` on SourceRef, ControlRef, SubscriberLNode, ControllingLNode: the bare name of a ProcessResource. `parseAncestorNamePath` yields one key per ancestor of the referrer, nearest first (`<ancestor path>/<name>`), the first one in the index wins; a value holding a `/` (a full path an earlier version wrote) is tried first and written again as the name once resolved.

### `lnode` — 7 pairs

Path to an LNode or IED LN, optionally followed by `.DO[.SDO…][.DA[.BDA…]]` qualifiers. The qualifier chain can be arbitrarily deep (e.g., `MMXU1.PhV.phsA.cVal.mag.f` — 5 levels).

`parseLnodePath` splits on `/`, finds the first `.` in the last segment, and returns everything before it as `lookupKey` and everything after as `qualifier`.

Two path formats share this strategy:

- **Substation hierarchy** (`LNodeSpecNaming`): path from SCL root through Substation elements to an `LNode`
- **IED object reference**: `IEDName/LDeviceInst/LNRef.DO[.SDO][.DA]` — targets `LN`/`LN0` inside the IED section (AccessPoint and Server are transparent in the index)

| Element      | Path attribute | Target  |
| ------------ | -------------- | ------- |
| ControlRef   | `controlled`   | LNode   |
| DAS          | `mappedDaName` | LN, LN0 |
| DOS          | `mappedDoName` | LN, LN0 |
| LNodeDataRef | `data`         | LNode   |
| ProcessEcho  | `source`       | LNode   |
| SDS          | `mappedDoName` | LN, LN0 |
| SourceRef    | `source`       | LNode   |

**Example (substation):** `SourceRef.source="S1/B1/PXCBR1.Pos.stVal"` → `lookupKey: "S1/B1/PXCBR1"` → populates `sourceLNodeUuid`.

`DOS` / `SDS` / `DAS` (`mappedDoName` / `mappedDaName`) are not resolved by this generic pass: the import stores them in canonical form with the mapped data rules (an absolute reference `PIU/CT_Function/I01ATCTR1.AmpSv` becomes `AmpSv` with the uuid of `I01ATCTR1`; a pair that repeats the default is removed). See `resolveMappedData`.

### `ied-address` — 2 pairs

References to ExtRef/ExtCtrl inside the IED section, identified by their `intAddr` attribute. ExtRef/ExtCtrl contribute `intAddr` as a path segment with `.` separator, so they are indexed at paths like `"PIU/CB_Function/LCBO1.TrCmd.stVal"`.

| Element    | Path attribute | Target  |
| ---------- | -------------- | ------- |
| SourceRef  | `extRefAddr`   | ExtRef  |
| ControlRef | `extCtrlAddr`  | ExtCtrl |

**Two variants**:

| Variant      | When                                | extRefAddr value                    | Lookup                                                                              |
| ------------ | ----------------------------------- | ----------------------------------- | ----------------------------------------------------------------------------------- |
| Full path    | LNode not mapped to IED             | `PIU/CB_Function/LCBO1.TrCmd.stVal` | Direct match                                                                        |
| IED-relative | LNode mapped to IED (`iedName` set) | `CB_Function/LCBO1.TrCmd.stVal`     | Fallback: prepend `iedName` from parent LNode → `PIU/CB_Function/LCBO1.TrCmd.stVal` |

**Implementation:** `parseReferencePath` returns `lookupKey` = raw value and `fallbackLookupKey` = `iedName + "/" + raw value` (when `iedName` is found in ancestry). `afterImport` tries the primary key first, then the fallback.

### `behavior-description` — 4 pairs

References within a BehaviorDescription scope. Paths are local — relative to the BehaviorDescription's parent element (typically an LNode), not absolute from the SCL root.

| Element   | Path attribute | Target     | Lookup strategy                              |
| --------- | -------------- | ---------- | -------------------------------------------- |
| InputVar  | `dataName`     | LNode      | Context path = LNode path; value = qualifier |
| InputVar  | `inputName`    | SourceRef  | Context path + `.` + stripped name           |
| OutputVar | `dataName`     | LNode      | Context path = LNode path; value = qualifier |
| OutputVar | `outputName`   | ControlRef | Context path + `.` + stripped name           |

**Context resolution:** `parseBehaviorDescriptionPath` walks ancestry backwards to find the nearest `BehaviorDescription`, then builds the path from all ancestors before it (e.g., `S1/B1/XCBR1`).

**Names, not stripped:** `inputName` / `outputName` is kept whole (a name may be `Trip(1).general`, an input may be `PTOC1.Op`). The lookup key is the BehaviorDescription's parent path joined with `.` (the name of a signal of that LNode), the fallback joined with `/` (a path down to the LNode, then the name). Signals are indexed at the end of the pass, named among their siblings (`indexSignals`), with the names an earlier version wrote as extra keys.

**Example:** `InputVar.inputName="Trip"` inside a BehaviorDescription under `S1/B1/XCBR1` → `lookupKey: "S1/B1/XCBR1.Trip"` → matches the indexed SourceRef → populates `inputUuid`.

### `unsupported` — 1 pair (VariableApplyTo XPath)

| Element         | Path attribute | Reason                                                     |
| --------------- | -------------- | ---------------------------------------------------------- |
| VariableApplyTo | `element`      | Relative XPath expression — not indexable during streaming |

**Why it's different from all other pairs:**

All other `tPathName` attributes contain **naming-based paths** (`S1/V1/B1/Protection`) — segments built from element `name` or `lnClass` attributes. VariableApplyTo's `element` attribute uses **XPath expressions** (`.//LNode//eIEC61850-6-100:LNodeSpecNaming`), despite sharing the same XSD type `tPathName`.

**Key characteristics:**

1. **Relative to context element** — the `.` means the element containing the `Private/Variable` (e.g. a Bay). The XPath evaluates from that context node.
2. **Can target multiple elements** — `//` is the descendant-or-self axis. `.//LNode` matches _every_ LNode under the context, not just one. One VariableApplyTo → N target elements → N UUID resolutions needed.
3. **XPath subset used in practice** — `.` (self), `//Element` (descendant by tagName), `/Element` (child by tagName), `[@attr="value"]` (attribute predicate). No unions, position predicates, or functions.

**Why the path index can't handle it:**

Our pathIndex is name-based: `"S1/V1/B1/Protection"` → UUID. XPath is **tag-name based**: `.//LNode` matches elements by tagName, not by their `name` attribute. These are fundamentally different lookup mechanisms. `.//LNode//LNodeSpecNaming` cannot be translated into a regular path index lookup.

**Why it can't be resolved during streaming (phase 1):**

XPath requires the full tree. A VariableApplyTo near the top of the file could reference elements that appear later. The target elements may not exist yet when the VariableApplyTo is encountered by the SAX parser.

**Future resolution approach:**

Post-import XPath evaluation in phase 2 (afterImport), once all records are in the database:

1. Detect XPath values (starts with `.` or `//`) during phase 1 → store context element + raw XPath in a pending list
2. In phase 2, for each pending XPath:
   - Decompose into location steps
   - Walk the record tree from the context element: `/` → children by tagName, `//` → descendants by tagName, `[@attr="value"]` → attribute filter
   - Result = set of matching records (1 or many)
   - Write `elementUuid` for each match

**Current safeguard:**

When a VariableApplyTo with an XPath `element` value is encountered during import, an `unsupported-xpath-reference` diagnostic is returned. This ensures the edge case is visible rather than silently skipped.

## Coverage summary

| Strategy               | Pairs                      | Status |
| ---------------------- | -------------------------- | ------ |
| `direct`               | 16                         | ✅     |
| `scoped-name`          | 1                          | ✅     |
| `ancestor-name`        | 4                          | ✅     |
| `lnode`                | 7                          | ✅     |
| `ied-address`          | 2 (+ IED-relative variant) | ✅     |
| `behavior-description` | 4                          | ✅     |
| `unsupported` (XPath)  | 1                          | ❌     |
| **Total**              | **34 / 35**                |        |

---

## Transaction API

| Function           | Concern              | Use when                                                                    |
| ------------------ | -------------------- | --------------------------------------------------------------------------- |
| `applyTypeIdRemap` | type-id references   | rewrite `lnType`/`DO.type`/... after a clone whose type-ids were reconciled |
| `writeProvenance`  | file-reference links | stamp the template a cloned root was instantiated from                      |

### `writeProvenance`

Writes an **instantiation / import provenance link**: an `SclFileReference` pointing
back at the source file, chosen by a discriminated `target`:

- `{ anchor: 'function', root }` — a fresh `FunctionSclRef` on the cloned `Function` (FSD).
- `{ anchor: 'application', root }` — a fresh `ApplicationSclRef` on the cloned `Application` (ASD).
- `{ anchor: 'document', fileType }` — appended to the target `Header > SourceFiles` (SSD / SCD):
  a whole-file source with no per-root wrapper.

Called by `instantiate.fsd` / `instantiate.asd` (root anchors) and the topology / document
verbs (document anchor).

```ts
await tx.reference.writeProvenance({ sourceQuery, target: { anchor: 'function', root } })
await tx.reference.writeProvenance({ sourceQuery, target: { anchor: 'document', fileType: 'SSD' } })
```

The kernel **self-sources** every field from the source document — no consumer dependency:

| `SclFileReference` attr | Source                                                         |
| ----------------------- | -------------------------------------------------------------- |
| `fileType`              | `FSD` / `ASD` (implied by anchor) or the `document` `fileType` |
| `version` / `revision`  | source `Header` (empty string when the Header omits them)      |
| `fileUuid`              | source `Header.uuid` (omitted when there is no Header)         |
| `fileName`              | `sourceQuery.getFilename()`                                    |

Notes:

- Root anchors **always create** a new ref (never reuse): a root may already carry
  composition-provenance SclRefs (preserved by instantiate), and each instantiation is a distinct link.
- The document anchor **appends** to `Header > SourceFiles` (the Header must exist) and uses the
  base-SCL `SclFileReference` (default namespace), not the 6-100 one.
- The 6-100 root ref element is auto-wrapped in `<Private type="eIEC61850-6-100">` by the serializer,
  so it serializes as `Function > Private > FunctionSclRef > SclFileReference`.
- This is the **write** counterpart of the `getProvenance` query.
