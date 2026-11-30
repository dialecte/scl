### Added

- **The commit refuses a write inside an IED with the fix engineering right.** A transaction that creates, updates or deletes a record inside an IED whose `engRight` is `fix` before and after it is refused at the commit with `IED_FIXED_WRITTEN` (`SCL4005`, `meta: { ied, record, status }`), nothing written; `tx.cleanUp.commitPrune({ collect: true })` lists every such record in `refusals`. Taking an IED out of the fix right, putting it in, and deleting it whole commit as before.
- **What the commit's own steps would write inside a fix IED is left out and listed.** `tx.cleanUp.commitPrune()` returns `fixedKept`: each write a step would make there (object reference values following a rename, the names given to a reference naming a created target, ...) with its `step`, each reference a rename left there (`step: 'renames'`), and each fix IED an edit would have stamped with the current SCD, once per IED (`step: 'minRequestedScdFiles'`). A reorder of a fix IED's children is a write too.

### Changed

- **`ENGINEERING_RIGHT_ATTRIBUTE` and `FIXED_ENGINEERING_RIGHT` moved** from the dataflow bookkeeping constants to the shared attribute constants (`constants/attribute-names.constants.ts`): import them from there.
