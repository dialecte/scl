### Added

- `dataflow.unsubscribe` accepts `cleanup: 'unused-data'` to remove unread data-set entries, empty data sets and unused
  control blocks when the publisher's capabilities allow it. Its result lists removed publisher data, retained items
  and changed configuration revisions. A data set changes only when `ConfDataSet` allows it (absent, `modify`
  defaulting to true, entries within `maxAttributes`). A control block is deleted only when no applicable setting
  reads `Fix`, absent values included; GOOSE ignores `dataLabel`. Fixed report buffer and sampled-value delivery
  modes also protect blocks of the other type. A publisher with a `fix` or `dataflow` engineering right keeps its
  publisher data regardless of owner, with a consistent reason for each right.

### Changed

- Data-set structure and reference changes now raise every surviving control block's configuration revision by
  10,000, including the delete cascade.
