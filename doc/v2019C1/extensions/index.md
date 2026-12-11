---
description: Overview of SCL-specific extensions for @dialecte/scl v2019C1 -- history, dataModel, dataflow, signature, specification, reference, lifecycle, info and cleanUp.
---

# Extensions

Extensions add domain-specific methods to `doc.query` and `tx` under named groups. They are plain functions registered via `mergeExtensions()` and bound automatically by `createSclProject`.

For a full explanation of how extensions work, see the [Writing Extensions](https://dialecte.github.io/core/guide/extensions/) guide in the core documentation.

## Registered modules

| Module          | Access on `doc.query`                                                                                                                              | Access on `tx`                                                                                                                | Reference                                                                                                              |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `cleanUp`       | -                                                                                                                                                  | `tx.cleanUp`                                                                                                                  | [Clean-up](./clean-up)                                                                                                 |
| `dataModel`     | `doc.query.dataModel`                                                                                                                              | `tx.dataModel`                                                                                                                | [Data Model](./data-model)                                                                                             |
| `dataflow`      | `doc.query.dataflow`                                                                                                                               | `tx.dataflow`                                                                                                                 | [Dataflow](./dataflow)                                                                                                 |
| `lifecycle`     | `doc.query.lifecycle.report` / `.checkTemplateUuids` / `.classifyIeds` / `.boundIeds` / `.implementationConflicts` / `.sourceRoot` / `.scenarioOf` | `tx.lifecycle.extract` / `.instantiate` / `.transplant` / `.update` / `.apply` / `.makeUnique` / `.reportMove` / `.applyMove` | [Extract](./extract) · [Instantiate](./instantiate) · [Transplant](./transplant) · [Update](./update) · [Move](./move) |
| `history`       | `doc.query.history`                                                                                                                                | `tx.history`                                                                                                                  | [History](./history)                                                                                                   |
| `info`          | `doc.query.info`                                                                                                                                   | -                                                                                                                             | [Info](./info)                                                                                                         |
| `reference`     | `doc.query.reference`                                                                                                                              | `tx.reference`                                                                                                                | [Reference](./reference)                                                                                               |
| `signature`     | `doc.query.signature`                                                                                                                              | -                                                                                                                             | [Signature](./signature)                                                                                               |
| `specification` | `doc.query.specification`                                                                                                                          | -                                                                                                                             | [Specification](./specification)                                                                                       |

`lifecycle` is a single module whose transaction/query methods nest by verb, so the public surface is `tx.lifecycle.<verb>.<recipe>` (e.g. `tx.lifecycle.extract.fsd`, `tx.lifecycle.update.asd`). The verb-agnostic two-track surface — `doc.query.lifecycle.report({ verb, sourceQuery, ref, anchor })` then `tx.lifecycle.apply({ ..., report })` — is the recommended consumer entry point (see [Update](./update#two-track-surface-—-report-apply)).

## Usage pattern

```ts
import { createSclProject } from '@dialecte/scl/v2019C1'

const project = await createSclProject({ storage: { type: 'local' } }).open('my-project')
const doc = project.openDocument(documentId)

// Query extension — read-only
const latest = await doc.query.history.getLatestHitem()

// Transaction extension — mutation
await doc.transaction(async (tx) => {
	await tx.history.addEntry({ filename, header, item })
	await tx.lifecycle.extract.ensureSubstationTemplateStructure()
})
```

## Public toolkit

Each built-in extension re-exports its constants, type guards and parameter/result types from `@dialecte/scl/v2019C1`, so you can reuse them when authoring custom extensions, hooks, validation or tooling. The runtime extension objects themselves are intentionally **not** re-exported.

```ts
import {
	RESOLUTION_TYPE, // reference
	DEFAULT_IGNORED_ATTRIBUTES, // signature
	type ImportTypesParams, // dataModel
	type KeepNameTypesFrom, // dataModel
	type ImportDeepParams, // transplant
} from '@dialecte/scl/v2019C1'
```

See each extension's exported surface: [reference](./reference#exported-constants), [signature](./signature#exported-constants--types), [data model](./data-model#exported-types), [transplant](./transplant).

### `lifecycle.classifyIeds`

```ts
const classifications = await doc.query.lifecycle.classifyIeds()
// [{ ied: { tagName: 'IED', id }, name, kind: 'implemented' | 'specification', basis }]
```

Every IED, in document order. An IED is a real device's IED (`implemented`) when an ICD or IID file is among its own source files (`IEDSourceFiles/SclFileReference` directly under the IED; a reference in the document header or in a list wrapped in a `Private` does not count, `basis: 'provenance'`), or when the document itself is an `.icd` file (`basis: 'icd-file'`). Any other IED is a specification IED (`basis: 'no-provenance'`). The manufacturer and the name play no part. The IEDs and the source file references are read by tag, not by walking the document. Types `IedClassification` (`{ ied, name, kind, basis }`), `IedKind` and `IedClassificationBasis` are exported.

### `lifecycle.boundIeds`

```ts
const { ieds } = await doc.query.lifecycle.boundIeds({ scopeRef: { tagName: 'Bay', id: bayId } })
// [{ ied, name, kind, basis, assignment: 'full' | 'shared', inside: { implements, specifies }, outside: { implements, specifies } }]
```

The IEDs tied to the LNodes an SSD extract of a Substation, VoltageLevel or Bay writes: what the scope and its levels hold, the own content of the levels above it (an LNode a level holds directly or through its equipment, not through a function, which the extract places for the scope only), and what the functions its applications compose hold, wherever they sit. An LNode is tied to the IED that implements it (its LN named by its `lnUuid`, else by its name path, else, for an unassigned LNode, by the `mappedLnUuid` of its data) and to the IED its specified naming names (`LNodeSpecNaming@sIedName`) when that IED does not implement it (listed once, as implemented, otherwise; a name several IEDs carry specifies nothing). Each IED comes with its classification (as `classifyIeds`), the LNodes on each side of the scope, and its `assignment`: `full` when the extract writes every LNode tied to it, `shared` when some sit outside (a station HMI, a gateway). An IED tied to nothing the extract writes is not listed; a logical node inside a `Private` implements nothing. A fixed number of reads, whatever the number of LNodes. Types `BoundIed`, `BoundIeds`, `BoundIedsParams`, `BoundLNodes` and `BoundIedAssignment` are exported.

### `lifecycle.implementationConflicts`

```ts
const { specifications } = await doc.query.lifecycle.implementationConflicts({
	iedRef: { tagName: 'IED', id: iedId },
})
// [{ lnode, logicalNode, ied, mismatches: [{ kind: 'ln-class' | 'data-missing' | 'type-data-missing', ... }] }]
```

The `LNode`s whose implementing logical node does not give what they specify, the binding kept, in document order: the class their specified naming keeps (`LNodeSpecNaming@sLnClass`), the data their `DOS` / `SDS` / `DAS` name in the type of the logical node each resolves to, the data objects their specified type requires. An `LNode` on no IED is checked for the data a mapping (its own, or the one of a `DOS` or `SDS` above it) implements in a real device's IED only; one bound to a specification IED's logical node is not checked, nor is data mapped into one. Given an IED, only the `LNode`s it implements, wholly or by their data. An IED update report lists the conflicts it brings, with their groups (`report.implementationConflicts`; see [Update](./update#what-an-ied-update-leaves-short-of-the-specification)). A fixed number of reads, whatever the number of `LNode`s. Types `ImplementationConflictsParams`, `ProjectImplementationConflicts`, `SpecificationConflict` and `SpecificationMismatch` are exported.

## Internal lifecycle building blocks

The lifecycle verbs are built on a shared engine that is **not** a registered `tx.*` module — consumers import its functions directly only when composing new verbs:

| Area     | Location                      | Reference                          |
| -------- | ----------------------------- | ---------------------------------- |
| `engine` | `extensions/lifecycle/engine` | [Update § Engine](./update#engine) |
