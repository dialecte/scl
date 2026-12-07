### Added

- Refusal `LNODE_BINDING_FIXED` (`SCL4007`) at the commit, with `meta: { ied, record, status }`: the transaction writes an LN link of an IED received from another project (`engRight` `fix` or `dataflow`, its `owner` not the Header id): an `LNode` bound to it, by its `iedName` or by its `lnUuid` naming one of its logical nodes, created, deleted, changed (anything under it included), rebound away from it, or an `LNode` bound to it. The `LNode`s bound to this project's IEDs stay this project's, in any bay.
- Refusal `RECEIVED_IED_ADDRESS_WRITTEN` (`SCL4008`) at the commit, with `meta: { ied, record, status }`: the transaction writes the addresses of such an IED, a `ConnectedAP` naming it by its `iedName` or by its `apUuid`, or anything under it. Allowed there: the `GSE` or `SMV` of a control block of a received `dataflow` IED that has no address yet, created with what it holds under the `ConnectedAP` of the access point serving the control block's logical device or of one whose `ServerAt` names it, whoever created the control block and whenever.
- Both: the IED is read as it was before the transaction and guarded while it keeps its right after it; deleting it whole or taking it out of its right is not refused. `commitPrune({ collect: true })` lists every refused record once; an `LNode` or element created or deleted with what it holds is named once.

### Changed

- A commit step's write in such an LN link or address (an `LNode` released from a logical node the transaction deleted, say) is taken back and listed in `commitPrune().fixedKept` with its step, and no longer listed in `released`.
- A delete's or an update's cascade leaves such a write out and lists it kept (an input of a received IED's `LNode` naming an `LNode` this project deletes stays as it is), unless the cascade follows the received IED's own deletion.
- `commitPrune().fixedKept` keeps the writes every guarding step takes back, in run order.

### Fixed

- A record deleted below a `SubNetwork` or a `ConnectedAP` that stays (a `BitRate`, an `Address` element) now stamps the IEDs of that subnetwork or `ConnectedAP` with the current SCD file, read through the deleted record's old parent chain: it stamped none, its ancestors being gone. A stamp the commit keeps off an IED with the `fix` right, or received with `dataflow`, is listed in `fixedKept` for those deletes too.
