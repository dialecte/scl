### Fixed

- The apply of an IED copy returns the effective report: its `warnings` are those of the copy as decided (none when the IED's group is skipped), in a dry run as in a commit; the report given is left as it was.
- The report of an IED copy before any decision no longer warns `input-not-registered`: the input row's `registration.kind` tells what the publisher's block takes, and the warning comes once the inputs are kept.
- An output (`ExtCtrl`) bound to an IED the file does not hold and holding nothing but that binding is no longer written bare: it is left out (`input-removed`) with its `Outputs` once empty, in an IED copy (its row's effect `deleted`), an IID first placement, a CID or ICD export and an SSD or SCD extract naming its source by uuid only; an `Inputs` or `Outputs` holding something else (a `Private`) stays; a `ControlRef` naming it loses its `extCtrlUuid`.

### Changed

- The warning `input-removed` may name an `ExtCtrl` as its source (`Ref<'ExtRef' | 'ExtCtrl'>`).
