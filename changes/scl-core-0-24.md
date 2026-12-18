### Changed

- **Breaking**: `@dialecte/core` is a peer dependency at `^0.24.0` (it was `^0.23.0`). Migration: install `@dialecte/core` 0.24.x next to scl; core 0.24.0 changes the storage registry and the SQLite engine and hub protocols, so every package and worker of an app must run the same core version. scl is built and tested on core 0.24.0.
