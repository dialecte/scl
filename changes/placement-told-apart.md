### Fixed

- `tx.lifecycle.makeUnique` answers `ok`, no longer `unresolvable`, for an element whose names are a sibling's while it names another element by uuid through a tuple reference (a `ConnectedAP`'s `iedName` and `apName`, a `GSE`'s or `SMV`'s `ldInst` and `cbName`, an `LNode`'s logical node names), as the report and the commit read it.
