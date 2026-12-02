### Added

- A fork on an open ICD: `scenarioOf.ied` answers `fork` for an update of the open ICD's IED, and `report` / `apply` / `update.ied` with `scenario: 'fork'` take over another version of the ICD into its IED and its Communication. A version is the same file by the `Header` uuid when both files state an edition that names its file (2007 C 5 on); otherwise the same device by the IED's manufacturer and type, reported with the warning `version-not-proven` (`instance`, `manufacturer?`, `type?`). When no uuid pairs the two IEDs, the open ICD's IED (an ICD holds one) is the other version's, and its elements are paired by their keys (`correlation: 'started-from'`). The other file's process part is not placed: `process-section-not-placed`. The consumer asks for every change to be decided with `decisionPolicy: 'every-change'`.
- `NOT_A_VERSION_OF_FILE` reason `other-device` (`manufacturer?`, `type?`, `otherManufacturer?`, `otherType?`): a version of an ICD without its own file identity whose IED names another manufacturer or type, or neither.
- `OPTION_NOT_AVAILABLE` reason `target-holds-one-ied`: an IED placed into an open ICD that holds its IED is refused, an ICD holds exactly one IED.

### Fixed

- A fork of a file whose `SubNetwork` carries no uuid pairs the subnetwork by its name instead of adding a second one beside it, and its connections follow the IED's access points as the fork pairs them.
- A fork of the same file whose elements carry no uuid of their own (given one on import) keeps the references naming them on the open document's elements, instead of writing the other version's uuids.
- A fork on an open ICD no longer places a second IED into it, and another file is refused with `NOT_A_VERSION_OF_FILE` instead of `OPTION_NOT_AVAILABLE` (`already-in-project`).
