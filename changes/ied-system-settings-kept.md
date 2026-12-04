### Added

- An IED update keeps the control block settings the device file lets the system tool configure: an attribute of a `GSEControl`, `SampledValueControl`, `ReportControl` or `LogControl` (and of its `TrgOps`, `OptFields`, `SmvOpts`) the file's `Services` mark `Conf` or `Dyn`, at the IED or at the access point, stays the project's; each difference is listed in `keptAttributeChanges` with reason `system-setting`. A setting left out is fixed: the file's attribute is written. A take-over naming the control block lists and writes the file's value.
- A name plate revision (`paramRev`, `valRev`) the newer file states lower than the project's is kept, listed in `keptTextChange` with reason `revision-only-rises`.
- An IED update that leaves a settable value (`SE`/`SP`/`SG`/`CF`) different from the newer file's while writing other values the same revision counts raises the `paramRev` (setting) or `valRev` (configuration value) of its logical node's `NamPlt` and of the `LN0` of its logical device: the greater of the project's and the file's, plus 10000; the report lists it as the change. When the update writes none of them, the project's revision stays, listed with reason `parameters-unchanged`. A revision the name plate does not state is not created.
- `KeptAttributeReason` gains `'system-setting'`, `'revision-only-rises'` and `'parameters-unchanged'`.

### Changed

- `TAKE_OVER_NOT_OFFERED`: its message and doc say a control block setting can be taken over too.
- The classification of who may change a part of an IED lives in `engine/change-ownership`, read by the change-ownership annotation of the report and by the walk.
