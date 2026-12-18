### Changed

- An SSD template whose `TEMPLATE` scaffolding holds several units at its first named level is placed whole, by `instantiate.ssd` and `update.ssd` (so a file `extract.ssd` wrote with several voltage levels comes back whole), whether or not the units are linked by a reference. A `ref` or `scopeRef` naming one unit is still a partial placement: that unit alone, with the units linked to it. `sourceRoot.ssd()` reads such a file as `found`, with the scaffolding as its root.
- An ISD carrying a specification of several unlinked bays places it whole: the IED and every bay under one voltage level.
- `SSD_SCOPE_AMBIGUOUS` (`SCL2003`) is raised only for several named substations with no `TEMPLATE` above them and none chosen.
- **Breaking:** an SSD template of several unlinked units no longer raises `SSD_SCOPE_AMBIGUOUS`: it is placed whole, so a consumer that offered the choice of a unit now places all of them unless it passes the unit as `ref`. Migration: pass the unit as `ref` (or `scopeRef`) to keep placing one unit.
- **Breaking:** an update naming no unit, or the scaffolding, on a project that holds only a partial placement widens it: the sibling units the project lacks are reported as added groups, and placed on apply. Migration: skip those added groups to keep the unit alone.
- **Breaking:** `sourceRoot.ssd()` reads a template of several units under a `TEMPLATE` scaffolding as `found` instead of `several`, and `candidate.linked` is always an empty list. Migration: read `found` as the whole template, and `several` only for several named substations.
- **Breaking:** an SSD template one of whose levels holds named elements and an element named `TEMPLATE` beside them (a named bay beside a `TEMPLATE` bay, a named substation beside a `TEMPLATE` one) is refused with the new `SSD_TEMPLATE_BESIDE_NAMED`, whatever `ref` names; it used to place the named element. Migration: keep the scaffolding or the named elements in the file, not both.
- Release guard: this change is released only together with the refusal of a template placed twice (the placed-twice change); neither ships alone.

### Added

- `SSD_TEMPLATE_BESIDE_NAMED` (`SCL2025`), the refusal of a level that holds named elements and an element named `TEMPLATE` beside them. `meta`: `parent`, `named`, `template`.
