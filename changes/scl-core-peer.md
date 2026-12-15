### Changed

- **Breaking: `@dialecte/core` is a peer dependency, at `^0.23.0`** (was a dependency pinned at 0.22.0; storage kinds
  version 24). An app installs `@dialecte/core` itself, so the app, scl and any other dialecte load one copy of core
  and one copy of its types.
  - Migration: add `@dialecte/core` at a version `^0.23.0` accepts to the app's dependencies, beside `@dialecte/scl`.
    A custom module passed to `createSclProject` or `doc.extend` under a key naming a query or transaction member is
    refused (`EXTENSION_NAME_RESERVED`); a key naming a public member is refused at compile time as well.
