### Changed

- To update an IED from a new version of its ICD with a `baseQuery` and no `targetInstance`, pass `scenario: 'template'`; with a `targetInstance` the scenario is `template` already.
- **Breaking:** `update.ied` given a report now compares `collisions` on an update too (before, only on a placement), and refuses a report that carries no target with `REPORT_TARGET_MISMATCH` (`meta: { field: 'report' }`). Migration: give `update.ied` the `collisions` the report was made with, and a report made by `report`. `update.ied` given a report of a source with an extension no IED is placed from is refused with `OPTION_NOT_AVAILABLE`, as `apply` refuses it.
- The source `Communication` of an IED is read once per placement, report or update and passed down, instead of once by each step that needs it. An IED report, an `update.ied` and an `instantiate.ied` read the source less when connection landings are asked for.

### Fixed

- What a new version adds inside a connection the project holds (a `GSE`, an `SMV`, a `P`, an address) is a change of its own in the update report, accepted by default and skippable by its decision. Before, it was written with the IED whatever the decisions, and listed nowhere when the IED itself did not change. A `GSE` or an `SMV` depends on the change adding its control block: accepting it with the control block skipped is refused with `DECISION_DEPENDENCY_SKIPPED`. The held connection has one writer: a skipped addition is not written.
- `update.ied` given a report compares the whole target of the report as `apply` does (`base`, `scenario`, `targetInstance`, `collisions`, `connectionLandings`, `leftOut`, and the others) before anything is written, and refuses a mismatch with `REPORT_TARGET_MISMATCH` (`meta.field`). Before, a report made for another IED, source or landings was accepted for the IED it was given to, and recorded its revision there.
