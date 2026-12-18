### Fixed

- An `update.ssd` of a template of several units on a project that holds one of the units twice under one parent is refused with `TARGET_INSTANCE_REQUIRED` (`reason: 'several-instances'`, `meta.instances` listing every unit placed twice) instead of reconciling one of the copies at random.
- An `update.ssd` started below the level of a placement (from one bay of a pair, or of a level of linked bays) no longer records a new revision of the file in the Header when it writes nothing: the project was not brought to that revision.

### Added

- `ReportWarning` `template-part-not-updated` (`reason: 'started-below-frame'`, `template`, `instance`): a template update of an SSD started below the level of its placement reconciles only what the start holds, and says that the level above was not compared.
- `meta.instanceAbove` on a `no-instance` refusal of an `update.ssd`: the project element above the start, the instance an update from it would reach.

### Changed

- **Breaking:** an `update.ssd` of a template of several units that reaches two copies of one unit under one parent now refuses (`several-instances`); it used to reconcile one. Migration: pass the level holding the copy to update as `targetInstance`, or remove the extra copy.
- **Breaking:** an `update.ssd` started below the level of a placement that writes nothing no longer lists a new revision in the Header. Migration: start from the level of the placement to bring the file to the new revision.
- Release guard: this change is released only together with the placement of a whole template under its scaffolding; neither ships alone, in scl 0.38.0.
