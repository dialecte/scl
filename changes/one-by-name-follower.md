### Fixed

- A `KDC` (`apName`), a `ServerAt` (`apName`) and an `ExtCtrl` (`apRef`, its `iedName` naming the IED or `@`) naming an access point by names alone follow its rename; a `ServerAt` or an `@` reference follows even while another IED holds its IED's name, since it does not name the IED.
- A control block renamed onto a sibling's name and then renamed again no longer leaves its names-only address naming the sibling unlisted.
- The references an IED rename leaves because another IED holds the name are listed in `commitPrune().notFollowed`, the specified namings of a specification IED's LNodes (`LNodeSpecNaming` `sIedName`) included.
- A reference created by names after an access point's first rename follows its later renames.
- An `IEDName` whose only uuid belongs to a pair that does not apply follows its IED's rename by name.
- A rename onto a name another element of its scope holds leaves the references naming it by names alone, listed (control blocks and logical devices as access points and IEDs already did); a name another element held only before or after the rename no longer stops the follow.

### Changed

- `commitPrune().notFollowed` and `commitPrune().fixedKept` compare, for each by-name reference a rename touched, the element it named before the transaction (or at its creation, or at its last write by the caller) with the element it names at the end: a reference naming the same element is not listed, whatever the renames between; a reference the hook followed and a later rename left naming another element is. A record renamed away and back is read too.
- `commitPrune().notFollowed` lists in the order of each record's first rename, then the registry order of the referrer tags (`Association`, `ClientLN`, `ConnectedAP`, `ExtCtrl`, `IEDName`, ...; an IED rename's list starts with its `LNodeSpecNaming`), then the lookup's order; `attribute` is `'value'` for an `IEDName` named by its text; an element is listed once per attribute a rename touched.
- **Breaking: `notFollowed` reasons name the end state.** `CommitPrune` `notFollowed[].reason` gains eight members (`ied-name-held-by-another`, `ied-name-held-by-none`, and the same for `access-point-name`, `control-block-name`, `logical-device-inst`), given for the first part of the reference's chain that names another element at the end; the four `*-shared` members now mean several elements hold the name at the end. A consumer matching `*-shared` to find a reference left by a rename must match `*-held-by-another`, `*-held-by-none` and `*-shared`; an exhaustive `switch` stops compiling until it handles the new members. `notFollowed[].element.tagName` widens to every by-name referrer (`KDC`, `ServerAt`, `ExtCtrl`, `ExtRef`, `LNode`, `LNodeSpecNaming`, ...): an exhaustive `switch` over it needs the new tags too.
- **Breaking: a left by-name reference in a guarded IED is in the kept list, no longer in `notFollowed`.** A reference that a rename left naming another element, where the commit's guard would hold its follow back (an IED with the `fix` right, or received with the `dataflow` right where following is none of the project's dataflow actions), is in `commitPrune().fixedKept` (`step: 'renames'`). A consumer reading `notFollowed` for such an IED's references reads `fixedKept` instead.

### Added

- `TUPLE_REFERENCE_PAIRS`: `via: { accessPoint: 'apRef' }` on the `ClientLN`, `Association` and `ExtCtrl` pairs, the access point their logical node is reached through.
