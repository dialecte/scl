### Added

- Copy of an IED through the lifecycle `report` / `apply` (`verb: 'ied'`, `scenario: 'copy'`), inside one document or from another document of the project. The copy is named by `collisions` (`number` by default, `refuse` gives `IED_NAME_TAKEN`), takes a uuid on every element, renews the `appID`, `smvID` and `ldName` it carries, and writes its `ConnectedAP`s under the project's subnetworks without their addresses (warning `address-not-carried`).
- References of the copy to other IEDs are offered in the groups `outside-references:input` and `outside-references:output`, dropped by default. A kept input is registered on its publisher's control block, or dropped with the warning `input-not-registered` (`full`, `fixed`, `access-point`). `OutsideReference` carries the `registration` it would write.
- A document of type ICD, IID or CID is refused as the target of a copy, and as its source with an ISD: `OPTION_NOT_AVAILABLE`, reason `copy-not-offered`.

### Changed

- `COPY_ROOT_TAGS_BY_VERB` lists `IED` for the `ied` verb.
