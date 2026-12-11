### Changed

- **Breaking:** an IED update given the version the IED was placed from compares a settable value and a shared attribute (a control block or data set setting, a logical node `prefix`, `inst` or `desc`) three ways: what the project left as the device file delivered follows the newer version; what only the project changed stays, listed as kept with the new reason `project-change` (it read `settable-value` or `system-setting` before); what both sides changed differently is a conflict, kept with the new reason `changed-on-both-sides` and undecided until `takeOver` or `keep` names it. `KeptAttributeReason` gains `'project-change'` and `'changed-on-both-sides'`: a `switch` over it must handle them.
- **Breaking:** a logical node `prefix`, `inst` or `desc` the project changed was overwritten by the newer version's (listed as written); given the base it is now kept, as `project-change`. `takeOver` naming an element, or `'all'`, now also decides the conflicts below it: the newer value replaces the project's own change there.
- `update.ied` given the base refuses an undecided conflict (`DECISION_REQUIRED`) before it writes; a `keep` naming an element holding no conflict and no not-permitted edit is refused `KEEP_NOT_OFFERED`.
- `ReportTarget` gains `base` (the base document id): `apply` and `update.ied` refuse another base, or none where the report had one, with `REPORT_TARGET_MISMATCH` (`meta: { field: 'base' }`).
- Given the base, every key-paired element takes the newer version's uuid as its lineage, and the IED records the revision, whatever its groups decided.
- The name plate revisions follow the three-way outcome of the values they count.

### Fixed

- An IED imported again (a revert, or a version applied after a skip) moves to the end of its `IEDSourceFiles` instead of staying where it was: the last reference names the file the IED holds.
