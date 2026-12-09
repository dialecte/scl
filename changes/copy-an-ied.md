### Added

- Copy of an IED through the lifecycle `report` / `apply` (`verb: 'ied'`, `scenario: 'copy'`), inside one document or from another document of the project. The copy is named by `collisions` (`number` by default, `refuse` gives `IED_NAME_TAKEN`), takes a uuid on every element, renews the `appID`, `smvID` and `ldName` it carries, and writes its `ConnectedAP`s under the project's subnetworks without their addresses (warning `address-not-carried`).
- References of the copy to other IEDs are offered in the groups `outside-references:input` and `outside-references:output`, dropped by default. A kept input is registered on its publisher's control block, or dropped with the warning `input-not-registered` (`full`, `fixed`, `access-point`). `OutsideReference` carries the `registration` it would write.
- A document of type ICD, IID, CID or ISD is refused as the target of a copy, and only an SCD or an SSD is read as its source: `OPTION_NOT_AVAILABLE`, reason `copy-not-offered`.
- A binding of the copy to something the project lacks is always reduced, inside one document as from another: an input becomes a placeholder keeping its internal address, an output is cleared, and a supervision of a control block the project lacks has its value cleared (the logical node stays). A supervision whose block no copied input names is now reduced; a supervision of a block the project holds follows the input group, and is cleared with its input when the block cannot register the copy, from another document too.

### Changed

- `COPY_ROOT_TAGS_BY_VERB` lists `IED` for the `ied` verb.
