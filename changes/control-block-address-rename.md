### Fixed

- A `GSE` or `SMV` addressing its control block by `ldInst` and `cbName` alone (no `cbUuid`, as a transaction that creates the address by names for an existing control block leaves it) follows the rename of its `GSEControl` / `SampledValueControl` (`cbName`) and of its logical device (`ldInst`), under every `ConnectedAP` of its IED; the commit then binds its `cbUuid`.
- A `ConnectedAP` made by names alone (no `apUuid`) follows the rename of its access point (`apName`).
- In an IED received from another project with the `dataflow` right, an address created in a transaction follows the rename, in that transaction, of the control block created for it; the commit accepts it as the address added. Renaming any other control block there is still refused.
- `commitPrune().fixedKept` no longer lists a follow write that the commit makes (a created address of a received dataflow IED renamed with its control block).
- The addresses a rename leaves because their names cannot tell the element from another are judged over the whole transaction, not only the state at the rename: another control block, access point, logical device or IED that held the name at any point of the transaction counts, so a later rename of the same transaction no longer picks up an address an earlier one left, and the commit's `notFollowed` agrees with the hook (an address created after the rename is not listed).

### Added

- `commitPrune().notFollowed` lists the `GSE`, `SMV` and `ConnectedAP` a rename left on the former name (`attribute` `cbName`, `ldInst` or `apName`), with the new reasons `control-block-name-shared` and `logical-device-inst-shared` beside `ied-name-shared` and `access-point-name-shared`.
