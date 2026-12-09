### Fixed

- A `KDC` (`apName`), a `ServerAt` (`apName`) and an `ExtCtrl` (`apRef`, its `iedName` naming the IED or `@`) naming an access point by names alone follow its rename; a `ServerAt` or an `@` reference follows even while another IED holds its IED's name, since it does not name the IED.
- A control block renamed onto a sibling's name and then renamed again no longer leaves its names-only address naming the sibling unlisted.
- The references an IED rename leaves because another IED holds the name are listed in `commitPrune().notFollowed`, the specified namings of a specification IED's LNodes (`LNodeSpecNaming` `sIedName`) included, and judged over the whole transaction like the other renames.
- A reference created by names after an access point's first rename follows its later renames.
- An `IEDName` whose only uuid belongs to a pair that does not apply follows its IED's rename by name.
- The commit preview judges a rename at the update that renamed the element, not at an earlier update of it (a description), on the name its IED held then; a reference the transaction wrote after the rename (its text, the IED it names, the logical device or control block an address names) is not listed for it.
- A control block or logical device renamed onto a name its scope holds and then deleted in the same transaction lists the addresses it left on the former name; `commitPrune().fixedKept` judges each rename as its hook did, at the update that renamed it.
- A rename onto a name another element of its scope holds leaves the references naming it by names alone, listed (control blocks and logical devices as access points and IEDs already did); a new name another element held only before the rename, or takes only after it, no longer stops the follow (the old name another element held earlier in the transaction still does).

### Changed

- `commitPrune().notFollowed` lists in the registry order of the referrer tags (`Association`, `ClientLN`, `ConnectedAP`, `ExtCtrl`, `IEDName`, ...; an IED rename's list starts with its `LNodeSpecNaming`), then in document order; an access point's entry gives the reason the rename's hook gave (`access-point-name-shared` before an IED name another IED took only afterwards).
- `commitPrune().notFollowed`: `element.tagName` may be any by-name referrer (`KDC`, `ServerAt`, `ExtCtrl`, `ExtRef`, `LNode`, `LNodeSpecNaming`, ...), and `attribute` is `'value'` for an `IEDName` named by its text; each reason now means: another element of the scope holds the old value at the rename or held it earlier in the transaction, or holds the new value at the rename; an element is listed once per attribute it was left on. Limits: only a record's first rename in the transaction is replayed (a later rename of the same record is not listed), and a logical device or control block moved to another IED after its rename is judged in its new place.

### Added

- `TUPLE_REFERENCE_PAIRS`: `via: { accessPoint: 'apRef' }` on the `ClientLN`, `Association` and `ExtCtrl` pairs, the access point their logical node is reached through.
