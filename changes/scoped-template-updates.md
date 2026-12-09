### Changed

- Breaking: `targetInstance` of the `fsd`, `asd` and `ssd` targets, and of `tx.lifecycle.update.fsd`, `.asd` and `.ssd`, is one element: a level (Substation, VoltageLevel, Bay...), a Function or SubFunction (`fsd`), or an Application (`asd`). A list is no longer accepted.
- Breaking: a template update whose `targetInstance` has no instance under or around it is refused with `TARGET_INSTANCE_REQUIRED` (`reason: 'no-instance'` for a level, `'not-an-instance'` for a Function, SubFunction or Application that is not, and is not inside, an instance). It used to place a new instance.
- Breaking: an Application as `targetInstance` reconciles every Function the Application composes, and a SubFunction reconciles the nearest instance holding it: its own Function instance, or the SubFunction itself if it is an instance. A level reconciles only the instances under it.
- Breaking: the copy target has no `targetInstance` field. A consumer that sends one with a copy must stop.
- Breaking: an `ssd` update whose `targetInstance` lies below the template's frame root reconciles only the primaries under it and leaves the frame as it is. To update the frame, name the template's own level as `ref`.
