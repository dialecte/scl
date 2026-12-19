### Added

- Copy a Bay: `lifecycle.report` and `lifecycle.apply` with `verb: 'ssd'`, `scenario: 'copy'`, a `Bay` as `ref` and a `VoltageLevel` as `anchor`, from the document itself or from another document of the project. The Bay is copied with everything it holds under the anchor in one transaction, a uuid of its own on every element, its node paths and the terminals naming them rebuilt, its LNodes released from their IED; no provenance is written.

### Changed

- **Breaking:** a copy of a function (`fsd`) suggests dropping its `source-signal` and `control-signal` groups, where it suggested keeping them: an input or an output naming an element outside the copy loses its link unless the consumer accepts the group. Migration: accept the groups the copy should keep (`decisions` on `outside-references:source-signal` and `outside-references:control-signal`).
- The `terminal-node` group of a copy lists the `NeutralPoint` naming a node outside the copy as well as the `Terminal`, and the `function-reference` group lists a category's `FunctionCatRef` as well as a role's `FunctionRef`; dropping the group drops them all.
