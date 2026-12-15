### Fixed

- `info.ofEach` tells a transaction by its `kind`: inside a transaction of a Document that another copy of `@dialecte/core` opened (an app, or a package that bundles its own copy of core), a record given is read again by ref and described as staged, as in a transaction of the same copy.
