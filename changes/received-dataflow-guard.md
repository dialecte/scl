### Added

- Refusal `IED_DATAFLOW_WRITTEN` (`SCL4006`) at the commit, with `meta: { ied, record, status, reason }`: the transaction writes inside an IED received from another project with the `dataflow` engineering right (its `owner` is not the Header id) what is none of this project's dataflow actions. `reason`: `not-a-dataflow-action`, `over-capability` (beyond the IED's Services: `max`, `maxAttributes`, `RptEnabled@max`, `ConfDataSet@modify`), `data-set-client-of-other-project` (an entry removed or reordered, or a data set removed, while an IED of another project receives it), `source-of-other-project` (an input from an IED of another project), `owner-changed` (the IED's `owner` set or removed: ownership moves only by import).
- Allowed on such an IED: registrations of this project's IEDs in its control blocks (removed, or moved from one IED of this project to another), data sets, entries and control blocks added within its Services, a data set's entries changed when only this project receives it, `confRev` raised with its data set, inputs from this project's IEDs, an input's source set, moved between IEDs of this project, or cleared, an input removed.

### Changed

- A commit step's write inside such an IED that is none of these actions (a reference followed after a rename, a value written again, a `MinRequestedSCDFile` stamp) is taken back and listed in `commitPrune().fixedKept`, as for an IED with the `fix` right.
