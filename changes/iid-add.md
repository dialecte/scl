### Added

- **The IED of an IID joins a project.** `report`, `apply` (`instantiate.ied`, `fileType: 'IID'`) and `scenarioOf.ied` take an IID's IED and place it as a fork. It keeps the IID's identity: its name, its uuids, its `templateUuid`s; an element without a uuid gets one. Its connections land with their addresses on the project's subnetwork of the same name. The IID is recorded last in the IED's `IEDSourceFiles`.
  - A uuid the project holds, of the IED or of its connections, is refused with `OPTION_NOT_AVAILABLE` (`already-in-project`) before the name is read. A taken name waits for a name in the report (`needsName`); the apply refuses a taken name with `IED_NAME_TAKEN`.
  - References to an IED the project does not hold are cut: an input without an internal address is left out, one with it loses its source, an output loses its binding, a receiver or report client is left out. Associations, key distribution entries and supervisions naming one are kept. References to an IED the project holds are kept. Each is listed in `report.warnings` (`input-removed`, `input-unbound`, `input-incomplete`, `input-bound-outside`, `ied-reference-left-out`, `ied-reference-dangling`, `supervision-source-absent`).
  - The project takes the IED as its own: a `fix` or `dataflow` engineering right and an `owner` other than the project's Header id are not written, listed as `ied-ownership-taken`.
  - `ReportWarning` gains these warnings.

### Changed

- **A binding carrying a uuid is classified by it.** The reference cut of an extract (CID, IID, SSD) or a placement judges an input or output by the uuids it carries, by the IED it names only when it carries none. Coherent bindings are classified as before. A binding whose names and uuids disagree follows its uuids: one naming an IED of the destination by name but by uuids nothing there is cut as naming an IED the destination does not hold, and one naming the IED itself (`@` or its own name) by a stale uuid is cut too.
- **The refusal reason `isd-instance-not-fork` is now `instance-file-not-fork`** (breaking): it covers an ISD instance and an IID placed other than as a fork, `meta.value` saying which (`'isd-instance'`, `'iid'`). An IED read from an IID is no longer refused `source-not-read`.
