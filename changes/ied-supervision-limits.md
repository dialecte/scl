### Added

- An IED update reads the file's `SupSubscription` (`maxGo` for `LGOS`, `maxSv` for `LSVS`) and gates the supervision logical nodes of the project. The maximum is the IED's: the IED-level `SupSubscription`, else the lowest of the file's access points', counted over the whole IED. The written ones are the file's, those `Resolution.supervision: 'keep-project'` keeps (or the last one the IED must hold), then the project's own. A project-made one (no lineage) is `removed` with `reason: 'supervision-not-admitted'` when the maximum is absent or 0, its logical device is gone from the file, or no logical node of its class staying in the device references the same type (by content, whatever the id). One that would pass the maximum, kept or own, is `removed` with `reason: 'supervision-over-max'`. Both removals are forced (`DiffNode.forced`, `DecisionGroup.forced`: suggested `accept`, an explicit `skip` refused with `DECISION_FORCED`). A number the file's logical node holds does not refuse: the own one is renumbered as before.
- With a maximum above 0, a file that drops the last logical node of the category leaves the project's first dropped one (`target-only`, `reason: 'supervision'`), unless `'keep-project'` keeps it already.
- `DiffNode.supervisionFindings`, on the IED an update changes, and the warnings `supervision-over-max` (the file's own logical nodes pass the maximum, or one was removed past it) and `supervision-last-removed`, once per category of the IED.
- `ElementReason` gains `'supervision-not-admitted'` and `'supervision-over-max'`.

### Changed

- A project's own `LGOS` or `LSVS` an IED update used to keep beside the newer file's is now removed when the file declares no `SupSubscription` (or no room, or no logical node of its type). Declare `maxGo` or `maxSv` in the file to keep it.
