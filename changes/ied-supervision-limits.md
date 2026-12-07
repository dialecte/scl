### Added

- An IED update reads the file's `SupSubscription` (`maxGo` for `LGOS`, `maxSv` for `LSVS`) and gates the project's own supervision logical nodes (no lineage). Absent or 0, or when its logical device or a logical node of its class referencing the same type (by content, whatever the id) is gone from the file, one is `removed` with `reason: 'supervision-not-admitted'`; above the maximum, with `reason: 'supervision-over-max'`. Both removals are forced (`DiffNode.forced`, `DecisionGroup.forced`: suggested `accept`, an explicit `skip` refused with `DECISION_FORCED`). A number the file's logical node holds does not refuse: the own one is renumbered as before.
- With a maximum above 0, a file that drops the last logical node of the category leaves the project's first dropped one (`target-only`, `reason: 'supervision'`).
- `DiffNode.supervisionFindings`, on the IED an update changes, and the warnings `supervision-over-max` (the file's own logical nodes pass the maximum, or the own ones removed past it) and `supervision-last-removed`, once per category.
- `ElementReason` gains `'supervision-not-admitted'` and `'supervision-over-max'`.

### Changed

- A project's own `LGOS` or `LSVS` an IED update used to keep beside the newer file's is now removed when the file declares no `SupSubscription` (or no room, or no logical node of its type). Declare `maxGo` or `maxSv` in the file to keep it.
