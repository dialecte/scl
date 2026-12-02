### Added

- Refusal reason `ied-frozen` (`OPTION_NOT_AVAILABLE`, `meta: { option: 'engRight', value }`): an update of an IED holding the `fix` or the `dataflow` engineering right is refused before anything is reported or written, by `scenarioOf.ied`, `report`, `apply` and `update.ied` alike (from an ICD or a template ISD, the IED found by lineage or started from).
- Warning `device-identity-differs` (`instance`, `manufacturer?`, `type?`, each `{ before, after }`): an IED update started from the IED the consumer names, from a file whose IED names another manufacturer or product type than that IED.

### Changed

- **Breaking: an update of an IED holding the `fix` right is refused with `OPTION_NOT_AVAILABLE` (reason `ied-frozen`), no longer with `IED_FIXED_WRITTEN`.** It comes before anything is written, and `report` and `scenarioOf.ied` refuse it too (`scenarioOf` returns it as `refused`). Code that caught `IED_FIXED_WRITTEN` from an IED update catches `OPTION_NOT_AVAILABLE` and reads `meta.option === 'engRight'`. `IED_FIXED_WRITTEN` stays for any other write into a `fix` IED.
- An IED update keeps the `ldName` of the IED's logical devices when the source IED lets the system tool name them (`Services/ConfLdName`); without it, the name follows the source. Nothing is listed for it.

### Fixed

- An IED update from a file whose IED states no `originalSclVersion` / `originalSclRevision` / `originalSclRelease` no longer clears the IED's: it keeps those its first file gave it. A file stating them is followed.
