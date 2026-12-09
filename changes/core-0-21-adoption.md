### Changed

- **Breaking: `@dialecte/core` is pinned at 0.21.0** (was 0.20.0). For library copies: the storage kinds are version 21, so a stored copy made by an earlier version is read as a new kind and must be reloaded.
- **Breaking: adding 6-100 content to a Private of another type (or to a Private of another namespace) is refused with `INVALID_PARENT_CHILD`, and nothing is written.** A 6-100 Private still takes it.
- **Breaking: a write that adds a child past its maximum is refused (`MAX_OCCURRENCES_REACHED`).** A copy of an IED still ends with one `MinRequestedSCDFiles`.
- The uniqueness checks no longer count a vendor look-alike (an element of the same name in another namespace) as a second element.

### Fixed

- Placing or updating an application from a source file when it already records another file now rewrites its one source-file reference to the source file (the latest source wins), instead of adding a second `ApplicationSclRef` that the schema does not allow. A function still keeps one `FunctionSclRef` per file.
