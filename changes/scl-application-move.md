### Added

- `reportMove` and `applyMove` move an Application with the Functions it composes, in one transaction: each Function lands on the level its own source level mirrors under the new parent (as a copy lands it), and the report lists them in `move.followers`. A Function another Application also composes, or one of whose SubFunctions another Application composes, stays where it is, listed in `move.staying` with the Applications sharing it; a level a Function lands on is chosen as a copy chooses it, and a level to create is refused with `OPTION_NOT_AVAILABLE`; under a Line or a Process every following Function lands under it. `ReportMoveParams` and `ApplyMoveParams` take `decisionMappings` for the levels the Functions land on, and a level left undecided is a `MAPPING_UNDECIDED` refusal of the report.

### Fixed

- A copy of an Application that sits on a level above the one its Functions share now lands those Functions on the mirror of their own level, instead of all under the level it is pasted under; a choice for the row of the Application's own level is judged like any other level row (`OPTION_NOT_AVAILABLE` for a level to create).
