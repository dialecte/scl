### Added

- An update offers to match a template's new element with the project's own of that name. A match the consumer declines sticks after the apply: the added element carries the template's lineage, so the next update offers nothing for it.

### Changed

- **Breaking:** an asd, fsd or ssd update from a newer template pairs a lineage-less project element of the same tag, name and parent with the element the template adds, where it used to add the template's element beside it (a sub-function, function or equipment was renamed `Aux_1`). With two such elements `apply` refuses with `MAPPING_UNDECIDED` until one is chosen. `MappingKind` gains `'match'`. Migration: decline the match with `{ create: {} }` under the mapping's `id` to keep the old result; choose one of the two candidates; handle `'match'` in a `switch` over `kind`.
