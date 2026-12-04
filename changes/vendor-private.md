### Added

- An update lists an SCL `Private` the new version adds as `added`, an empty one (a flag, a `source` link) too, and writes it with its content.
- An update removes a `Private` the new version dropped when its IED writes that `type` elsewhere (the device's own data; a `type` found elsewhere in the file does not count), listed `removed`; a `type` the new version never writes (another tool's, the project's) is left alone, unlisted.
- Several `Private`s of one `type` on one element are paired in order and flagged `pairedAmongTwins`, so the report warns `identical-elements-paired-in-order`.
- `DiffNode.contentReplaced`: a `modified` SCL `Private` holding XML of another namespace whose content differs, replaced as one change.
- An IED update given the version it was placed from lists a dropped `Private` the project changed as `removed-but-changed`, and one the project deleted that the new version changed as `deleted-but-changed`; one the project deleted and the new version left as it was stays deleted.

### Changed

- A `Private` holding XML of another namespace is compared whole, no longer element by element: one change, its group decided on its own under an IED. A `Private` holding the extension's own elements is walked as before. FSD, ASD and SSD updates alike.
- A `Private` holding XML of another namespace inside an added element is listed as one `added` node, instead of one node per element it holds.
