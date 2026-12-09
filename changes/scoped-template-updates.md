### Changed

- Breaking: `targetInstance` of the `fsd`, `asd` and `ssd` targets, and of `tx.lifecycle.update.fsd`, `.asd` and `.ssd`, is one element: a level (Substation, VoltageLevel, Bay...), a Function or SubFunction (`fsd`), or an Application (`asd`). A list is no longer accepted.
- Breaking: a template update whose `targetInstance` has no instance under or around it is refused with `TARGET_INSTANCE_REQUIRED` (`reason: 'no-instance'` for a level, `'not-an-instance'` for a Function, SubFunction or Application that is not, and is not inside, an instance). It used to place a new instance.
- Breaking: an Application as `targetInstance` reconciles every Function the Application composes, and a SubFunction reconciles the Function holding it. A level reconciles only the instances under it.
- Breaking: the copy target has no `targetInstance` field. A consumer that sends one with a copy must stop.
