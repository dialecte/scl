### Added

- An IED update keeps the control block settings the device file lets the system tool configure: an attribute of a `GSEControl`, `SampledValueControl`, `ReportControl` or `LogControl` (and of its `TrgOps`, `OptFields`, `SmvOpts`) the file's `Services` mark `Conf` or `Dyn`, at the IED or at the access point, stays the project's; each difference is listed in `keptAttributeChanges` with reason `system-setting`. A setting left out is fixed: the file's attribute is written. A take-over naming the control block lists and writes the file's value.
- A name plate revision (`paramRev`, `valRev`) the newer file states lower than the project's is kept, listed in `keptTextChange` with reason `revision-only-rises`.
- `KeptAttributeReason` gains `'system-setting'` and `'revision-only-rises'`.

### Changed

- `TAKE_OVER_NOT_OFFERED`: its message and doc say a control block setting can be taken over too.
- The classification of who may change a part of an IED lives in `engine/change-ownership`, read by the change-ownership annotation of the report and by the walk.
