### Added

- Applying the report of a substation template (`verb: 'ssd'`) places the IEDs it carries with the scope, on a first placement: the IEDs of the report's carried groups the decisions accept, under the placement's identity (new uuids, the template's as `templateUuid`), their connections poured into the project's `Communication` one IED at a time (two IEDs on one subnetwork the project lacks give one `SubNetwork`), one type closure for all of them, one identity pass with the scope (an `LNode` bound to a carried logical node names the copy). `instances.ieds` (`verb: 'ssd'`) lists them. `instantiate.ssd` takes `ieds` (default: the IEDs the scope's own LNodes are bound to or specified on; a fork places none), `inputBindings`, `collisions` and `fileType`, and returns `ieds`.
- The carried IEDs are named in the template's order against the project's IEDs and each other: numbered by default, the consumer's chosen name first, refused under `collisions: 'refuse'` when taken (`IED_NAME_TAKEN`). The report's name proposals are claimed the same way, so a proposal is the name written (`S1` and `S1_1` carried into a project holding `S1`: `S1_2` and `S1_1`). Each copy is cloned under its final name: nothing of the project follows a name it never had.
- `transplant.deep` takes `attributes`: per source record id, the attributes its clone is written with over the source's.
- What the placement cloned naming a carried IED by name follows the name its copy took: a tuple reference with no uuid, an `LNodeSpecNaming@sIedName`, and an object reference value of a carried IED naming one of its logical devices by the IED's name.
- `resolution.inputProposals` is applied: a chosen input takes the uuid of each element chosen for it, names kept.

### Changed

- An input of a carried IED from an IED the placement does not carry is written by its names only: every uuid the template gave it is cleared.
- The document's `SourceFiles` entry and each carried IED's `IEDSourceFiles` entry record the type of file the report read (`SCD` for an SCD template); `instantiate.ssd` and `update.ssd` called directly record `SSD` unless given `fileType`.
- A carried IED skipped leaves an `LNodeSpecNaming` naming it as specified (`sIedName` kept).
- An IED placed alone (`verb: 'ied'`) is cloned under the name it takes (the consumer's chosen name, else its own, numbered when taken), its connections naming it: a project value or a project input naming the template's name by name only no longer follows a chosen or numbered name. Its object reference values naming its own devices follow its name.
