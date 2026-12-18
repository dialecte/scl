### Fixed

- `report` and `apply` refuse, before anything is read or written, a `resolution` holding a value its field does not take, with the new `RESOLUTION_VALUE_INVALID` (`SCL1017`; `meta`: `field`, `value`, `allowed`, and `key` for an entry of `decisions` or `mappings`). `report` given a resolution of `null` reads it as absent instead of raising a `TypeError`.
- **Breaking:** a resolution that was accepted is now refused: a field name `Resolution` does not have, `decisions` or `mappings` that are not a map, a decision that is none of `'accept'`, `'skip'`, `{ action, values? }` (a value such as `'decline'` was read as accept), a mapping that is neither `{ existing }` nor `{ create }` (read as a creation), a word outside the ones a field takes (`referencesByName: 'nevr'` was read as `'placeholders'`), `takeOver` or `keep` that is neither `'all'` nor a list of `{ element }`, a `consumerManagedTags` that is not a list of tag names, and an `afterApply` that is not a function. Migration: give each field one of the values the `Resolution` type lists.

### Added

- `RESOLUTION_VALUE_INVALID` (`SCL1017`), the refusal of a resolution value its field does not take.
