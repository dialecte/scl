### Fixed

- `tx.lifecycle.makeUnique` and the placement of an element answer `ok` for an element whose names are a sibling's while it names another element by uuid through a tuple reference (a `ConnectedAP`'s `iedName` and `apName`, a `GSE`'s or `SMV`'s `ldInst` and `cbName`, an `LNode`'s logical node names), as the report and the commit read it. They answered `unresolvable`.
- The engine's numbering of a taken key (placement, `makeUnique`, the review's proposed values) compares the siblings the same way: a sibling told apart by uuid no longer makes every numbered value look taken.
