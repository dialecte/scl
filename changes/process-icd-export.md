### Added

- `extract.ied` with `fileType: 'ICD'` writes the process ICD of a real IED: the device type of the IED, a template of no project. The IED is named `TEMPLATE` with uuids of its own and holds no `IEDSourceFiles`, `MinRequestedSCDFiles`, `owner` or `engRight`; every binding is cut (an input or output written without its source, an input without internal address left out), an `LGOS` or `LSVS` naming a control block of another IED keeps its place with its reference cleared (told `supervision-source-absent`), one naming a block of the IED itself following the rename, receivers, report clients and the associations and key distribution entries naming another IED are left out and told (those naming the IED itself stay, naming `TEMPLATE`), its connections carry no address (each told `address-not-carried`) and keep their physical connections, and the part of the substation it implements is written with the project's identifiers, its logical nodes naming `TEMPLATE` and the IED's new uuids, its top level named `TEMPLATE` when it is the only one (several side by side keep their names, told by the new warning `top-levels-not-named`). An IED held only partly is refused `IED_PARTIAL` and a specification IED `IED_NOT_IMPLEMENTED`; `includeSubstation`, `interactingIeds` and `clientRefs` are refused (`OPTION_NOT_AVAILABLE`). The suggested file name is `<IED>.icd`.
- `ReferencePolicy` may leave out an input naming nothing and holding no internal address (`input.unbound: 'remove'`, reported `input-removed`) and an association or key distribution entry (`association` action `'remove'`, reported `ied-reference-left-out`); the existing presets are unchanged.

### Changed

- `query.lifecycle.exportOptions` lists four entries (`ISD`, `CID`, `IID`, `ICD`): a consumer matching the list length sees one more.

### Fixed

- An ISD template no longer carries a `MinRequestedSCDFiles` entry on its IED: the one its own rename stamped is deleted after the rename.
