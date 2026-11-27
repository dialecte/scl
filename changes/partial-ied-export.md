### Added

- `extract.ied` refuses to write a CID or an IID of an IED the project may hold only partly. That is an IED with the `fix` or `dataflow` engineering right whose `owner` is absent or is not the project's `Header` id (the `provenanceQuery` document's when given): another project's IED, received in part.
  - It throws the new error `IED_PARTIAL` (`SCL2021`) before anything is written, after `IED_NOT_IMPLEMENTED` and before `IED_NOT_CONNECTED`. `meta: { ied, engRight, owner?, project? }`, with `owner` and `project` when the IED holds an owner.
  - Such a file would describe the whole IED from a part of it.
  - An IED whose `owner` is the project's `Header` id is written as before, including the project's own IED set to `fix` while its data flow is engineered elsewhere. So is any IED held with the full right.
- `query.lifecycle.exportOptions` refuses the CID and the IID of such an IED with `IED_PARTIAL`, comparing the owner with the document's own `Header` id. When an owner must be compared and the document names itself in no `Header` id, it throws `ASSERTION_FAILED`, as the export does.
- The exported type `IedExportRefusal` gains the `IED_PARTIAL` member, with its own `meta`. Code that switches exhaustively on its `key`, or types its `meta` as `{ ied }` alone, needs that case.
