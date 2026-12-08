### Fixed

- The commit-time subscription bookkeeping raises the `paramRev` of the name plate of a supervising logical node and of the `LN0` of its device, by 10000 and once per device, when it clears a supervision value outside `unsubscribe`, as any change made in a configuration file does. A revision it cannot raise (not an `INT32`, or past `2147483647`) is left as it is, never thrown.

### Added

- `paramRevsNotRaised` on the commit preview (`tx.cleanUp.commitPrune()` and the report of a prepared transaction; `CommitPrune`) lists the revisions the commit could not raise. It is present only when non-empty; a plain commit does not report it.
