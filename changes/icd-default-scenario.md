### Changed

- **Breaking:** an ICD reported or applied into a project without a `scenario` places a new IED unless `targetInstance` names one to update, as `query.lifecycle.scenarioOf` answers; before, it was the update of the IED placed from it. A report made before the change is refused at apply (`REPORT_TARGET_MISMATCH`, `meta: { field: 'scenario' }`). Migration: pass `targetInstance` to update an ICD-placed IED (and `scenario: 'template'` with a `baseQuery`, which is otherwise refused with `REVISION_BASE_WITHOUT_FORK`).
- `REPORT_STALE` gains the kind `placed`: a report of a new IED applied after another IED was placed from its source (the same report applied twice, or another report of it applied first) is refused, naming that IED. A `switch` over its `kind` must handle it.
- `ReportTarget` gains `placedFrom`: for an ICD placed with no scenario, the record ids of the IEDs the project held placed from the source when the report was made.
