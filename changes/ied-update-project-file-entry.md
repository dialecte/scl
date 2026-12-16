### Added

- An IED updated from its IID leaves its entry for the project's own file (the `MinRequestedSCDFile` whose `fileUuid` is the project's `Header` uuid) to the project: it is never listed nor written, and it is stamped when the update writes a configuration change.

### Changed

- An update of an IED from its ICD or ISD, and of an IED copy a template update carries, no longer lists nor writes the IED's entry for the project's own file when given no base version.
