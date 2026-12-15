### Changed

- **Breaking:** an IED update no longer adds a second connection for an access point the IED already connects, wherever it sits (an access point under `Default_Subnet` no longer gains a `W1` copy), and what the new version adds inside that connection (a `GSE`, an address) still lands in it. Migration: none needed; a consumer that removed the duplicate by hand can stop.
- **Breaking:** an access point the IED holds that nothing connects, for which the new version ships a connection, is offered as a group of its own (suggested accept) instead of being written with the IED's changes. Migration: accept or skip that group, or pass its source `ConnectedAP` in `leftOut`.
- **Breaking:** the connections of an access point the update adds ride the group that adds the access point, and are written with it. Migration: accept the access point's group to get its connection; a consumer that skipped that group now gets neither the access point nor its connection.
- `update.ssd` of IED copies reads the same rule: a copy connected under another subnetwork name gets no second subnetwork, and a copy whose only change is such a connection group is no longer reported unchanged: accepting that group alone records the new revision in the copy (an IED update does the same).

### Added

- `instantiate.ied`, `update.ied` and `report` / `apply` (`verb: 'ied'`) take `connectionLandings` (a source `ConnectedAP`'s record id to `{ existing }` a project subnetwork or `{ create: { name } }`) and `leftOut` (the connections not placed): the default stays where the standard puts a connection. The report records both and an apply asking for others is refused with `REPORT_TARGET_MISMATCH`.
- `CONNECTION_LANDING_REFUSED` (`SCL2024`), raised before anything is written, with `meta.reason` (`name-taken`, `not-a-subnetwork`, `not-a-connection`, `landed-and-left-out`, `access-point-landed-twice`, `types-differ`).
- Report warnings `connection-landing-type-differs` (a connection landed on a subnetwork of another type, written as asked) and `connection-landing-ignored` (a landing or a left-out naming a connection the project already holds).
- A subnetwork the placement adds under a landed name lists its rename (and a type change) in `attributeChanges`.

### Fixed

- An access point whose addition is skipped is no longer connected, no `ConnectedAP` with a dangling `apUuid` is written.
