### Fixed

- An `update.ssd` of a template of several units on a project that holds one of the units twice under one parent is refused with `TARGET_INSTANCE_REQUIRED` (`reason: 'several-instances'`, `meta.instances` listing every unit placed twice, in the template's order and the document's) instead of moving equipment between the copies.

### Added

- `ReportWarning` `template-part-not-updated` (`reason: 'started-below-frame'`, `template`, `instance`): a template update of an SSD started below the level of its placement reconciles only what the start holds, and says that the level above was not compared.
- `meta.instanceAbove` on a `no-instance` refusal of an `update.ssd`: the project element above the start, where the instance sits (not a start to choose).

### Changed

- **Breaking:** an `update.ssd` of a template of several units that reaches two copies of one unit under one level is refused (`several-instances`) from the level, the substation or with no element named, whatever the decisions: leaving the moved groups out no longer gets through. `meta.instances` is what is in the way, not a list to pick from. Migration: keep one placement of the template (delete the bays of one placement) or hold one placement per voltage level; a functions-only update then takes one start per bay, and a function the template adds or drops is not reached from a bay.
- **Breaking:** `ReportWarning` gains the member `template-part-not-updated`. Migration: handle it in an exhaustive switch over `ReportWarning.code`.
- An `update.ssd` started below the level of a placement that writes nothing no longer lists a new revision of the file in the Header: the project was not brought to that revision. To bring the file to the new revision, start from the level of the placement.
- Release guard: this change is released only together with the placement of a whole template under its scaffolding; neither ships alone, in scl 0.38.0.
