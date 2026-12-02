---
description: Data Model extension for @dialecte/scl v2019C1 — resolve LNodeType/DOType/DAType/EnumType trees and content-addressed import into a target DataTypeTemplates.
---

# Data Model

The `dataModel` extension resolves the IEC 61850 data model for `LNode`, `LN` and `LN0` records, and imports the required types into a target `DataTypeTemplates` section — content-addressed, so structurally-identical types are deduplicated and divergent ones are forked.

## Types

### `ResolvedDataModel`

Returned by `resolve`. A flat snapshot of all data model types reachable from the input records.

```ts
type ResolvedDataModel = {
	lnodeTypes: Scl.TrackedRecord<'LNodeType'>[]
	doTypes: Scl.TrackedRecord<'DOType'>[]
	daTypes: Scl.TrackedRecord<'DAType'>[]
	enumTypes: Scl.TrackedRecord<'EnumType'>[]
}
```

## Query methods

Access via `doc.query.dataModel`.

### `resolve`

Walks the data model tree starting from a list of `LNode`, `LN` or `LN0` records. For each record it follows `lnType` → `LNodeType` → `DO.type` → `DOType` → `DA.type` → `DAType`/`EnumType`. Deduplicates by `id`.

```ts
resolve(params: {
  records: (Scl.TrackedRecord<'LNode'> | Scl.TrackedRecord<'LN'> | Scl.TrackedRecord<'LN0'>)[]
  lnodeTypeIds?: readonly string[] // LNodeTypes walked from their id too, whether or not a record names them
}): Promise<ResolvedDataModel>
```

```ts
const root = await doc.query.getRoot()
const { LNode: lnodes = [] } = await doc.query.findDescendants(root)

const model = await doc.query.dataModel.resolve({ records: lnodes })
console.log(model.lnodeTypes.length) // → number of unique LNodeType records
```

## Transaction methods

Access via `tx.dataModel` inside a `doc.transaction()` callback.

### `importTypes`

Resolves the type closure of the given `LNode`/`LN`/`LN0` records and imports it into the current transaction's `DataTypeTemplates` (created if absent), **content-addressed**. For each type, bottom-up:

- **reuse:** a structurally-identical type already exists in the target → its id is reused (dedup). By default the target keeps its id (`keepNameTypesFrom: 'target'`); pass `keepNameTypesFrom: 'source'` to adopt the incoming id instead and repoint the target's existing referrers;
- **preserve:** no structural match and the id is free → clone, keeping the id;
- **fork:** no match but the id is taken by _different_ content → clone under a new content-hash id (`<forkPrefix><id>_<hash>`, prefix optional) and propagate the fork to referrers.

A displaced type — the old version of a forked id — is removed, with the types only it named, when nothing names it any more, and the fork takes its id back; this prune stays inside the call so the id is free for the fork, and reads the document with the same rule as the commit prune of [`pruneUnusedTypes`](./clean-up#pruneunusedtypes).

Child type references inside the imported types — and the `lnType`/`type` of the instances passed in `cloneMappings` — are repointed to the reconciled ids in the same transaction. Every clone is repointed, an `LNode` naming an IED included: a clone is never an implementation of the target, it takes the type its source names.

`followers` are logical nodes the target already holds, matched to logical nodes of the source (an instance following a newer template: `{ source, target }`, `TypeFollower`): each takes the type its source names — its source's closure is imported with the `records`' and it is pointed at the id that closure resolves to, whatever id it named before (an equal type the target holds is reused, a free id kept, a taken one forked). The type a follower leaves is removed once nothing in the document names it any more, with the types only it named (the rule a commit applies to every transaction: a type is unused when no `lnType` / `type` names it, whatever the `bType` of the data attribute naming it); a fork whose original id that frees takes the id back, and so does a fork an earlier call with followers minted for the same content (`<forkPrefix><id>_<hash>`) once its original id is free, every referrer following (the instances of one template followed one after the other end under one id); a call without followers leaves forks as they are. So a type only the followers named is updated in place, under its id; a type anything else names — another element of the project, a logical node of an IED — is left as it is, and the followers move to a fork. With an empty / non-colliding target and no `cloneMappings`, the result is byte-identical to a plain id-preserving clone.

> Structural equality is computed by [`signature.elementSignature`](./signature).

```ts
importTypes(params: {
  sourceQuery: Scl.Query
  records: (Scl.TrackedRecord<'LNode'> | Scl.TrackedRecord<'LN'> | Scl.TrackedRecord<'LN0'>)[]
  lnodeTypeIds?: readonly string[] // LNodeTypes walked from their id too, whether or not a record names them
  cloneMappings?: Scl.CloneMapping[]   // repoint cloned instances' lnType/type on fork
  followers?: TypeFollower[]           // { source, target }: target logical nodes taking their source's type
  forkPrefix?: string                  // optional prefix; id is always <forkPrefix><id>_<contentHash>
  keepNameTypesFrom?: 'source' | 'target' // dedup: which side keeps the type name (default 'target')
}): Promise<{
  idRemap: Map<string, string>                              // source type id -> reconciled id
  stats: { reused: number; preserved: number; forked: number; reclaimed: number }
}>
```

Typical use: when extracting a function to a new `.fsd` file, import the data model types the function depends on (this is what [`transplant.deep`](./transplant#deep) does internally).

```ts
const sourceDoc = project.openDocument(sourceDocumentId)
const targetDoc = project.openDocument(targetDocumentId)

const { LNode: lnodes = [] } = await sourceDoc.query.findDescendants(functionRecord)

await targetDoc.transaction(async (tx) => {
	const { idRemap, stats } = await tx.dataModel.importTypes({
		sourceQuery: sourceDoc.query,
		records: lnodes,
	})
	// stats -> { reused, preserved, forked }
})
```

### Observability

`importTypes` drives the transaction's progress bar — a single nested plan over its phases (pre-existing index → source loop → repoint → reclaim), each captioned (`Indexing existing types…`, `Importing <id>`, `Repointing references…`, `Reclaiming ids…`), so the sub-bar advances per source type instead of freezing on a large closure. Under `dev.perf`, it emits a `scl::importTypes` span with `::preExistingIndex` / `::sourceLoop` / `::remap` / `::reclaim` sub-spans, read via `doc.perf.report()` (nothing is written when `dev.perf` is off).

### `unlockLNode`

Unlocks an `LNode` bound to an (S-)IED, so its data model can be changed and it can be allocated again. An `LNode` is locked while an IED is assigned to it (`iedName` set and not `None`, see `isLNodeLocked`).

```ts
unlockLNode(params: UnlockLNodeParams): Promise<UnlockLNodeResult>
```

In one transaction, in this order:

1. The values the system tool owns go; the rest of the LN that implements it stays, since the IED tool owns its data model and values. For each `DAS` of the LNode, the `DAI` its data path names in that LN (found while the binding still names it) loses its `Val` when all of these hold:
   - its effective `valImport` is true: its own, else that of the `DA` / `BDA` it gives its value for, else `false` ([`readValueImport`](#readvalueimport)); `valKind="Set"` alone is not enough;
   - it holds exactly one `Val`, with no `sGroup`;
   - that `Val`, trimmed, equals the `DAS`'s one `Val`, else (the `DAS` holding none) the `DA` / `BDA` type's default `Val`; a `DAS` or type default counts only as exactly one `Val`, with no `sGroup` and not blank.

   The `DAI` goes with it only when nothing else is left on it (no attribute but `name` / `ix`, no child), and each `SDI` / `DOI` above it the same, walking up. An `sAddr`, a `desc`, a `valImport` written on the `DAI`, another `DAI` keep what holds them.

2. Its input subscriptions are ended with `dataflow.unsubscribe`, including the other `ExtRef`s that
   implement the same data-object-level signal. An `ExtRef` holding an internal address stays and
   loses its subscription binding; one without an internal address is removed. Registration and
   supervision bookkeeping follows the unsubscribe result. `cleanup` (`'subscriptions'` by default, or
   `'unused-data'`) is passed to `dataflow.unsubscribe`: with `'unused-data'`, the publisher data no
   remaining subscriber reads goes where the publisher's capabilities and engineering right allow it,
   else it is listed in `unsubscribe.kept`. The unlock ends what the specification linked to the
   LNode, and nothing else: `unsubscribeOthers` defaults to `false`; when `true`, the specified and
   implemented inputs of other LNodes naming the unlocked LNode end too (with the `ExtRef`s that
   implement the same data object through the same control block, even when no `SourceRef` links
   them), and the implemented `ControlRef`s of other LNodes controlling it are unlinked
   (`extCtrlUuid` / `extCtrlAddr` removed, the `ExtCtrl` kept), listed in `unlinkedControls`. An input
   of another IED reading the unlocked LNode that no `SourceRef` links stays subscribed. Its own
   `ControlRef` and any dangling input link are unlinked, with the same `ExtCtrl` / input behavior as
   an ordinary unlock.
3. It goes back to its specification, kept by its `LNodeSpecNaming`, which is left as it is. Specified on a specification IED (an IED with no ICD or IID among its source files) holding the logical node its specified naming names, no other LNode bound to that logical node, and not unlocked from that IED itself: bound to that logical node, `iedName`, `ldInst`, `prefix`, `lnClass`, `lnInst` from its specified naming and `lnUuid` that logical node's uuid. Otherwise assigned to no IED: `iedName="None"`, `lnUuid` cleared; `ldInst`, `prefix`, `lnClass`, `lnInst` are those of its `LNodeSpecNaming` (`ldInst` removed when it names no logical device). `lnType` stays.

An `LNode` assigned to no IED is left as it is; its `unsubscribe` result is empty.

It answers what it did to the LN's data and subscriptions, for a consumer to show:

- `removed`: each element removed, a `Val` then the `DAI` / `SDI` / `DOI` it left empty, walking up (values in no set order).
- `kept`: per `DAI` a `DAS` names whose value stays, `{ dai, specification, reason }`, `reason` one of `not-imported`, `not-one-value`, `setting-group`, `no-specified-value` (no single plain value specified: the `DAS` holds several, blank or setting-group `Val`, or none and its type default is not one plain `Val`), `value-changed` (checked in that order). A `DAS` naming no `DAI` is in neither list.
- `unlinkedControls`: the other LNodes' `ControlRef`s the unlock unlinked (empty without `unsubscribeOthers`).
- `unsubscribe`: the result of `dataflow.unsubscribe` (`unbound`, `removed`, `unlinked`, `registrations`,
  `supervisions`, `kept`, `fcdas`, `dataSets`, `controlBlocks`, `confRevs`).

```ts
const { removed, kept } = await doc.transaction((tx) =>
	tx.dataModel.unlockLNode({ lnode: { tagName: 'LNode', id: 'lnode-1' } }),
)
// kept -> [{ dai: { tagName: 'DAI', id: 'dai-1' }, specification: { tagName: 'DAS', id: 'das-1' }, reason: 'value-changed' }]
```

### `readValueImport`

Whether the system tool may import the value of a `DAI` (its effective `valImport`), from `@dialecte/scl/v2019C1` with the other helpers: the `DAI`'s own `valImport`, else that of its `DA` / `BDA`, else `false`; `true` and `1` are true. Synchronous, on records you hold. The lifecycle's settable values read it too.

```ts
readValueImport({ instance: dai, dataAttribute: da }) // -> true | false
```

## Exported types

The `dataModel` module re-exports the parameter and result shapes of `importTypes` and `unlockLNode` for typing call sites and tooling.

```ts
import type {
	ImportTypesParams,
	ImportTypesResult,
	ImportTypesStats,
	KeepNameTypesFrom,
	LogicalNodeRecord,
	TypeFollower,
	KeptValue,
	KeptValueReason,
	UnlockLNodeParams,
	UnlockLNodeResult,
} from '@dialecte/scl/v2019C1'
```

| Type                | Description                                                                                                                                   |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `ImportTypesParams` | Parameters of `importTypes` (`sourceQuery`, `records`, `lnodeTypeIds?`, `cloneMappings?`, `followers?`, `forkPrefix?`, `keepNameTypesFrom?`). |
| `ImportTypesResult` | Result of `importTypes` (`idRemap`, `stats`).                                                                                                 |
| `ImportTypesStats`  | Per-run reconciliation counts — `{ reused, preserved, forked, reclaimed }`.                                                                   |
| `LogicalNodeRecord` | A logical node whose closure is imported: an `LNode`, `LN` or `LN0` record.                                                                   |
| `TypeFollower`      | A logical node of the target taking the type its source names: `{ source, target }`.                                                          |
| `KeepNameTypesFrom` | On a dedup, which side keeps the type name — `'source' \| 'target'`.                                                                          |
| `UnlockLNodeParams` | Parameters of `unlockLNode` (`lnode`, `unsubscribeOthers?`, `cleanup?`).                                                                      |
| `UnlockLNodeResult` | Result of `unlockLNode` (`removed`, `kept`, `unsubscribe`, `unlinkedControls`).                                                               |
| `KeptValue`         | A `DAI` whose value an unlock keeps: `{ dai, specification, reason }`.                                                                        |
| `KeptValueReason`   | Why: `'not-imported' \| 'not-one-value' \| 'setting-group' \| 'no-specified-value' \| 'value-changed'`.                                       |
