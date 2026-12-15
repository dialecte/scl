### Changed

- **Breaking: `@dialecte/core` is a peer dependency, at `^0.23.0`** (it was a dependency pinned at 0.21.1). An app installs `@dialecte/core` itself, so the app, scl and any other dialecte load one copy of core and one copy of its types.
  - Migration: add `@dialecte/core` at a version `^0.23.0` accepts to the app's dependencies, beside `@dialecte/scl`, and move the app's other dialecte packages to core 0.23.0 in the same step, so its lockfile holds one `@dialecte/core`.
  - `bindExtensions` is removed from core: use `doc.extend(modules)`.
  - A module key that names a query or transaction member is refused (`EXTENSION_NAME_RESERVED`), and a key naming a public member is refused at compile time as well: register the module under another key.
  - A copy of core at another version finds no storage kind registered by this one (`PROJECT_STORAGE_NOT_REGISTERED`): load one version of core per page. Stored data is not affected.
