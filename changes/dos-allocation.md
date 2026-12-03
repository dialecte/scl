### Changed

- `query.dataflow`: the allocation of a signal reads the data mapping of its logical nodes. The other side is the IED of the logical node implementing the data the signal names (the `DAS`, `SDS` or `DOS` mapping of that data first, else the LNode's own mapping), and an LNode assigned to no IED is allocated to the one IED its data mappings name (none when they name several, or a real and a specification IED). `ofIed` and `crossing` list such signals on that IED. A signal naming mapped data of an LNode that is bound elsewhere now reads the IED its data names: `allocation` and `mappedIeds` change for documents that carry data-level mappings.

### Added

- `query.dataflow`: the `mappedLnUuid` of the data a signal names on the other LNode, and the `lnUuid` of its two LNodes, that name no logical node are listed in `implementation.dangling`.
