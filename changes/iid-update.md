### Added

- An IED of a project is updated from its IID: `report`, `apply` and `update.ied` given `scenario: 'fork'` and a `targetInstance` on a project check the IID is that IED's file, by its uuid (`correlation: 'lineage'`) or, under another uuid, by its name and device (`correlation: 'name'`, read as `started-from`, the project's uuids kept), and list its changes as any fork's. `scenarioOf.ied` answers `fork` for an update from an IID.
- The refusal reason `other-name` (`NOT_A_VERSION_OF_FILE`, `meta: { iedName, otherIedName }`): an IID of another name than the IED it names, carrying its uuid or not (an IID never renames the IED); `other-ied` and `other-device` also refuse an IID of another IED or device.
- The report warning `min-requested-scd-not-met` (`instance`, `required: { fileUuid, version, revision }`, `named?`): an IID naming the project's file at another version or revision than the IED's own entry, or not at all.
- An update from an IID tells the engineering right or owner it names that the project keeps (`ied-ownership-taken`), and a process part it holds (`process-section-not-placed`).

### Changed

- A fork from an IID given a `targetInstance` on a project updates that IED; it was refused as a first placement of an IED the project already holds. `scenarioOf.ied` for an IID given a `targetInstance` answered `{ refused }` with `OPTION_NOT_AVAILABLE` (`meta: { option: 'source', value: 'iid' }`), on a project and on an open ISD alike; it now answers `fork`, refused `NOT_A_VERSION_OF_FILE` (`other-file`) on an open ISD of another file. `report` and `update.ied` with `scenario: 'fork'` refused it with `OPTION_NOT_AVAILABLE` (`meta: { option: 'scenario', value: 'fork' }`, `already-in-project`) when the project held the IID's IED uuid; when it held none, the `targetInstance` was ignored: a second IED was placed when its name was free, or `update.ied` refused `IED_NAME_TAKEN` when its name was taken (a uuid-less IID of the IED it names).
