### Added

- Updating the instances of a substation template from a newer revision (`report` / `apply` / `update.ssd`, `verb: 'ssd'`, `scenario: 'template'`) reconciles the IED copy of each instance it covers: one IED instance per S-IED copy in the report, found by the template IED's lineage and its tie to the instance's LNodes (never by name), the IED update written per copy (the instance's own bay binds what it gains to its own copy), `targetInstance` scoping the copies too.
- Warning `ied-not-in-instance` (`reason` `absent` or `ambiguous`, `source`, `instance`, `implementedBy`): an IED the template carries that an instance holds no copy of (or several, `ambiguous`) is listed, never added again (an IED the newer template gained is listed the same way).
- Warning `ied-changes-not-applied` (`reason`, `ied`, `source`, `instance`, `implementedBy`, `changes`): a copy the update leaves as it is, with what it would have changed: `replaced-by-real-ied`, `real-ied` (the template's IED is a real device's) or `ied-frozen` (its engineering right freezes it). A real IED is never written by this update.
- `UpdateSsdParams.takeOver` (the values the project keeps that the consumer takes the template's for), read by the IED copies.
- The report of a `template` update of a substation template lists, in `otherIedImpacts`, what an IED copy's update would change in another IED, its groups waiting for a decision (`changes-another-ied`), as the IED update does.

### Changed

- The references an instance's frame gains are repointed with the logical nodes of its IED copies (`updateProcessSection` hands `redirectMappings` to the frame's repoint).
