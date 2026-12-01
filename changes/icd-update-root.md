### Added

- An IED of the project is updated from a new version of the ICD it was placed from (`report` / `apply` / `update.ied` with `verb: 'ied'`, `scenario: 'template'`). The IED is found by lineage, else, when no lineage of the project names the source's IED (an ICD without uuids, imported anew), the update starts from the IED `targetInstance` names: a real IED (its own `IEDSourceFiles` list an ICD or an IID) that lists a file of the source's type and carries a `templateUuid`. Its elements pair with the source's by their keys, never one the project made (no `templateUuid`): the source element is added beside it, and a logical node the project made holding the key of one the source adds takes the next free `inst` of its prefix and class (`DiffNode.givesWayTo`, listed in the added node's group). The IED itself is never removed, and two IEDs placed from one ICD are each updated from one opened newer version. Never found by its name.
- `ReportInstance.correlation` (`'lineage' | 'started-from'`) and `scenarioOf.ied`'s `correlation` say how the updated IED was found.
- Warning `keys-paired` (`count`, `twins`): an update started from the IED the consumer names tells its key pairings once, instead of one `element-paired-by-key` per element.
- Refusal reason `no-lineage` (`TARGET_INSTANCE_REQUIRED`): an update from an ICD started from a real IED of that file type that carries no `templateUuid`, a copy of the device.
- An IED started from takes the source IED's uuid as its `templateUuid` when the update writes anything of the file, so the next update from the same document finds it by lineage.

### Changed

- An ICD's IED found in the project is updated instead of refused with `OPTION_NOT_AVAILABLE` (`source-not-updated`).
- An IED update reads the connection of an access point the walk paired by key as the project's: an unchanged connection is no change, and none is added twice.
- An object reference value an IED update (from an ICD or a template ISD) adds or takes over, naming one of the IED's logical devices by the source's IED name, is written naming it by the IED's project name, when the system tool maintains it (`ObjRef`, `valImport` true). The report still lists the source's value as the file holds it.
- An IED update (from an ICD or a template ISD) keeps the IED's `engRight` and `owner`: they are the project's state, never taken from the file it reads. An IED holding the `fix` right is no longer stripped of it, so the update is refused at the commit (`IED_FIXED_WRITTEN`), the IED as it was.
- The collision check of a placement or an update reads a key field an element does not write with its schema default (an absent `prefix` of a logical node is `""`), so neither writes a duplicate logical node key; `findViolationInScope` and `findConstraintViolation` take `fieldDefaults` (`'stored'` by default, as before).
