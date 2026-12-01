### Added

- **Already shipped in 0.33.0, missing from its notes: the commit-prune preview comes from the prepare, with no second run of the commit.**
  - `doc.prepare(write, { reports: true })` hands back what the commit prunes: the containers, the unused types, the moves' removals, the LNodes released, the references normalised and the writes kept in a fix IED.
  - The preview sits in the prepare's reports under the new export `COMMIT_PRUNE_REPORT`: read it with core's `readHookReport({ reports: prepared.reports, key: COMMIT_PRUNE_REPORT })`.
  - It is the value `tx.cleanUp.commitPrune()` gives when called last in the transaction, taken from the one run of the commit's steps the prepare makes; `prepared.commit()` commits exactly what it describes.
  - A transaction the commit refuses fails the prepare, so the report's `refusals` is always empty. A prepare without `reports: true` and a transaction build make no report.
  - `tx.cleanUp.commitPrune()` is unchanged, for a preview inside the transaction and for `{ collect: true }`.
