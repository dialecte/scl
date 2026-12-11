### Changed

- **Breaking: `@dialecte/core` is pinned at 0.22.0** (was 0.21.1; storage kinds version 23). Breaking for library
  copies: load one core version per page.
  - Migration: update `@dialecte/core` beside `@dialecte/scl`. A caller that feeds the SCL import session itself derives
    uuids only when it passes core's `contentHash` to `createSclImportSession` and `parsedAttributes` with each record;
    without either, none is derived.
- **Breaking:** an import of a file whose elements carry no uuid now gives each such element a uuid derived from the
  file's bytes and the element's place in the file: the same file imported twice holds the same uuids, two different
  files share none. A uuid the file gives, and uuids minted on a write, are as before; stored projects keep theirs.
  - Migration: under the `template` scenario (the default of `query.lifecycle.report` and `tx.lifecycle.apply`), a
    second import of bytes already placed now finds the IED placed from the first; to place another IED from the same
    file, name `scenario: 'instantiate'`. A placement under `template` or a fork from such a re-import is refused
    `OPTION_NOT_AVAILABLE` (`already-in-project`).

### Added

- The SCL import session asks core for the file's content hash (`hashImportedFile`), and `createSclImportSession`
  takes core's session params.
- The repository's tooling runs on `@dialecte/cli` 0.14.0 (was 0.13.0; nothing changes for a consumer): cli 0.13's
  `skills generate` listed core 0.22's reserved query member `kind` as an extension namespace.
