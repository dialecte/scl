### Added

- `dataflow.unsubscribe` accepts `cleanup: 'unused-data'` to remove unread data-set entries, empty data sets and unused
  control blocks when the publisher's capabilities allow it. Its result lists removed publisher data, retained items
  and changed configuration revisions. A data set changes only when `ConfDataSet` allows it (absent, `modify`
  defaulting to true, entries within `maxAttributes`). A control block is deleted only when no value of its settings
  element reads `Fix`, absent values included. A publisher with a `fix` engineering right, or a `dataflow` one owned by
  another project, keeps all of its publisher data.

### Changed

- Data-set structure and reference changes now raise every surviving control block's configuration revision by
  10,000, including the delete cascade.
