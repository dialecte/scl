### Added

- A `SubFunction` is the root of a copy (`verb: 'fsd'`, `scenario: 'copy'`), inside the document itself and from another document of the project, with everything a `Function` root gets: a uuid of its own on every element, the lineage as copied, the outside-reference groups, the joins to the roles and categories naming it, the locks of a role or category the copy lands inside, a name a sibling holds numbered, the refusals the commit would raise. It lands as the tag the definition admits under the anchor: a `Function` under a level, a Line or a Process, a `SubFunction` under a `Function` or a `SubFunction`.
- `LifecycleVerbTarget` gains a copy arm of `fsd` whose `ref` is a `Function` or a `SubFunction`.
- `reportMove` lists, and `applyMove` refuses, a move under a parent the definition does not admit (`INVALID_PARENT_CHILD`): a `SubFunction` under a Bay, among others.

### Changed

- `placedFunctionTag` is exported from the `helpers` of the package: the tag a function takes under a parent (a Function under a level, a SubFunction under a Function or a SubFunction), read from the definition, so a consumer can drop its own mapping.
- **Behaviour:** a SubFunction root outside a copy (`instantiate`, `template`, `fork`, and `tx.lifecycle.update.fsd`) is refused with `OPTION_NOT_AVAILABLE`.
- **Behaviour:** a Function moved under a Function (or any parent the definition does not admit) is refused by `reportMove` and `applyMove`, not demoted.
- An application copied from another document drops, from a role it creates, the references to functions it does not copy, and tells each (`copy-reference-dropped`, one warning per reference, no longer also `reference-not-placed`). The role keeps the references to the copied functions.

### Fixed

- Copying an application from another document no longer clones a role with every reference it held, naming functions that are not in the target document.
- Core 0.18.0 admits any child under an element taking elements of another namespace (a Bay, among others), so a move was not refused there: the move checks the definition's parents itself.
