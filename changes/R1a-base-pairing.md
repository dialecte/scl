### Added

- Refusal `DEVICE_FILE_HOLDS_SEVERAL_IEDS` (`SCL1016`): the device file an IED template update reads holds several IEDs.
- An IED update from a new version of its ICD takes `baseQuery`, the previous version of that ICD (`report` / `apply` / `update.ied`, `verb: 'ied'`, `scenario: 'template'`). The project's elements pair with the base by lineage, else by key; the base's pair with the new version by `uuid`, else by key. An element the new version drops that the project changed inside is listed `removed-but-changed`; an element the project deleted that the new version changed inside is listed `deleted-but-changed`; both wait for a decision (`DECISION_REQUIRED` when left out, `update.ied` included). An element the project deleted that the new version left unchanged stays deleted, unlisted.
- `DecisionRequiredReason` gains `'removed-but-changed'` and `'deleted-but-changed'`.
- `REVISION_BASE_OTHER_FILE` with reason `template-base`: the base is another device than the source.

### Changed

- `REVISION_BASE_WITHOUT_FORK` carries `meta.verb`; `REVISION_BASE_OTHER_FILE` of a fork carries `meta.reason: 'revision'`.
- An element the system tool made that gives way to one the newer version adds gives way (renumbered) in an update given its base, whether the IED is started from or found by lineage: the walk adds what the base does not pair.
- The device identity and the base IED are found by the IED's name, else the file's only IED, never by position.
- `REVISION_BASE_WITHOUT_FORK` no longer refuses a base given to an IED template update; the other verbs still refuse it.
- `update.ied` given a base and no decisions refuses `DECISION_REQUIRED` (`meta.elementIds`) when the project and the newer version both changed an element.
- The specification beside an IED is not paired with the base: the lineage still tells what it loses.
- These element rules also reach elements the device owns, until the ownership classifier lands.
