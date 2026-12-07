### Changed

- **Breaking:** requires `@dialecte/core` 0.20.0 (pinned exactly, was 0.19.0).
- **Breaking:** an eIEC61850-6-100 element sits under the parents its definition lists, or in an SCL `Private` whose `type` is `eIEC61850-6-100`, nowhere else: `tx.move` into a `Private` of another `type` or a vendor `Private` is refused (`INVALID_PARENT_CHILD`); the test helpers' schema assertions report 6-100 content in a `Private` of another `type` (`[containment]`). The config declares it as core's `wildcardHolders`. Import does not check placement.
