### Added

- An IED update decides the entries of a project's data set the newer file drops by what the device lets the system tool do. In a data set the file fixes (a naming control block whose `datSet` setting is not `Conf` or `Dyn`, `ConfDataSet modify="false"`, or more entries than `maxAttributes`) the entry is `removed`, `reason: 'data-set-fixed'`. In another data set it stays the project's (`target-only`, `reason: 'data-set-modifiable'`, group suggested `skip`), unless keeping it passes `maxAttributes` (`removed`, `reason: 'data-set-over-max'`, the warning's `reason` telling it from a fixed data set). Both removals are forced: written whatever the decisions. Given the version the IED was placed from, an entry that version held is `removed` and one the project added is kept.
- `DiffNode.forced` and `DecisionGroup.forced`: a removal the device states (the entries of a fixed data set, or past `maxAttributes`) is a group of its own, suggested `accept`, never waiting for a decision (under `every-change` too); an explicit `skip` for it is refused with the new error `DECISION_FORCED` (`SCL2022`).
- `DiffNode.reason` (`ElementReason`), and the warning `data-set-entries-removed` (once per data set whose entries the device decides).
- `Resolution.supervision` (`SupervisionPolicy`: `'follow-source'` or `'keep-project'`): without a version of the IED, `'keep-project'` keeps the supervision logical nodes (`LGOS`, `LSVS`) the file dropped (`target-only`, `reason: 'supervision'`) and the value of those it holds (`keptTextChange`, reason `supervision`).
- `KeptAttributeReason` gains `'supervision'`.
- `IedCapabilities` reads `ConfDataSet` (used) and `SupSubscription` (read for I2b2's gating, not used yet); `OwnershipPolicy` lists the fixed data sets.

### Changed

- The `confRev` of a control block naming a data set that keeps the project's own entries becomes the greater of the project's and the file's, plus 10000, unless the update changes no entry and the block's `confRev` already stands above the file's (applying the same file again).
