### Added

- A registration whose `apRef` names no access point of the subscriber's IED is listed in `implementation.dangling` of the input, the registration still resolved. An `apRef` naming an existing or `ServerAt` access point is not listed.

### Fixed

- Renaming an access point carries its name to the `apRef` of the `IEDName`, `ClientLN` and `Association` naming it by name only, within the IED they name. Nothing follows when two IEDs share the name or another access point of the IED holds the old or new name (the references then show in `dangling`), and an IED with the `fix` right is left. An IED update does not yet list these as impacts on other IEDs.
