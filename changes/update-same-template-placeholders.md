### Fixed

- An update from the template an instance was placed from no longer lists a change, nor writes one, for a subscriber or controlling placeholder that names a logical node and no process resource: it is paired with its own copy by its name and logical node.
- An update from the same template no longer lists a change for a behaviour input or output that repeats the uuid of its own logical node, whether the template, the project or both hold it.
- A report of a placement that leaves references out now keeps each group's primary and companions as the very nodes of its tree, instead of copies that a decision could not find there.

### Changed

- `identity.query.resolveIdentity` returns the kind `fields` instead of `positional` for a `SubscriberLNode` and a `ControllingLNode`: their key is `inputName` and `pLN`, `outputName` and `pLN`. Pairing children by key now pairs these two tags by that key, where it took the first one in order.
