### Added

- `tx.dataflow.subscribe` assigns the supervision of a GOOSE or sampled value subscription: when the subscriber IED does not supervise the control block yet and holds exactly one free LGOS / LSVS (its `setSrcRef` holds no value, and its `valKind` is `Set` or its `valImport` is true), the `setSrcRef` takes the reference to the publisher's control block (`<ldName>/LLN0.<name>`, else `<IED name><inst>/LLN0.<name>`) and the `paramRev` of that logical node and of the `LN0` of its logical device is raised by 10000, from the value the logical node states: its instance's, else its type's (the name plate is then created on the instance). A logical node that lacks the supervising data object or its `setSrcRef` is free when its type holds a writable one: it is created. With none free, several free or only read-only ones, nothing is written and `SubscribeResult.supervisions.leftToImplement` lists the control block with `why: 'none-free' | 'several-free' | 'not-settable' | 'no-reference'` for `implement` to settle.
- `SubscribeResult.supervisions` (`{ assigned, leftToImplement, paramRevs }`) and the types `SubscribeSupervisions`, `SubscribeSupervisionLeft`, `SubscribeSupervisionWhy`, `ParamRevChange`.
- `UnsubscribeResult.paramRevs`.

### Changed

- `tx.dataflow.unsubscribe` raises the `paramRev` of the logical node whose `setSrcRef` value it clears and of the `LN0` of its logical device by 10000, once per call.
