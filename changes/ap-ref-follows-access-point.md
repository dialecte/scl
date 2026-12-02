### Added

- A registration whose `apRef` names no access point of the subscriber's IED is listed in `implementation.dangling` of the input, the registration still resolved. An `apRef` naming an existing access point of that IED is not listed.

### Fixed

- Renaming an access point carries its name to the `apRef` of the `IEDName`, `ClientLN` and `Association` naming it by name only, within the IED they name. Nothing follows when two IEDs share the name or another access point of the IED holds the old or new name: the references are listed in the new `notFollowed` of the commit preview (`tx.cleanUp.commitPrune()`, additive) with the reason, and the `IEDName` and `ClientLN` that an input resolves to also show in `dangling`. An IED with the `fix` right is left and listed in `fixedKept`. An IED update does not yet list these as impacts on other IEDs.
