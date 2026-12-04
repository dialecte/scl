### Changed

- `query.dataflow`: the LNodes of an implementation-only dataflow are read through the data mapping too. On the sender side, an LNode whose `DOS`, `SDS` or `DAS` the logical node named by the `ExtRef` implements, for the data the `ExtRef` names, is listed, and an LNode mapped to that logical node whose named data is mapped elsewhere is not. On the subscriber side, an LNode assigned to no IED some data of which the logical node holding the `ExtRef` implements is listed. `lnodes` changes for documents that carry data-level mappings.
