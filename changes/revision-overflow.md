### Added

- A name plate revision (`paramRev`, `valRev`, `INT32`) an IED update raises past `2147483647`, or from a value that is no `INT32`, is not raised: the project's value stays and the report lists it once per name plate on the `Val`'s node (`DiffNode.revisionNotRaised`) and in `report.warnings` (code `revision-not-raised`, `reference`, `attribute`, `value`, `refusal: 'invalid' | 'overflow'`). The bound is read from core's value check (`validateValue`), not from a table of ours.
- `subscribe` (`supervisions.paramRevsNotRaised`) and `unsubscribe` (`paramRevsNotRaised`) list the parameter revisions they could not raise for the same reason; `unsubscribe` with a cleanup lists the control blocks whose `confRev` it could not raise in `confRevsNotRaised`. `ParamRevNotRaised` is exported.
- A removal's side effects (`DecisionGroup.sideEffects`, the delete preview) list a control block whose `confRev` the delete cascade cannot raise as `conf-rev-not-raised` (`RemovalSideEffect.effect`), beside its `cleared`. The commit leaves the counter as it is.
- The update report warns `conf-rev-not-raised` for a control block whose `confRev` the apply leaves unraised when it removes an entry of deleted data (the entry's node carries `confRevNotRaised`). Both previews read the decision their writer uses.
- `extract.ied` warns `conf-rev-not-raised` (`reference`, `value`, `refusal`) for an affected control whose `confRev` it cannot raise.
- `RevisionNotRaised` and `ConfRevNotRaised`, the types of `DiffNode.revisionNotRaised` and `DiffNode.confRevNotRaised`, are exported.
- A report control stating no `confRev`, which its definition requires, is refused (`invalid`) and not raised, as a stated invalid value is; a GOOSE or sampled value control stating none has nothing to raise.

### Changed

- **Breaking: the results of the dataflow verbs gain required fields.** `UnsubscribeResult.paramRevsNotRaised` and `UnsubscribeResult.confRevsNotRaised`, and `SubscribeSupervisions.paramRevsNotRaised`. Code that builds or fully spells these types must set them.
- **Breaking: unions widen.** `RemovalSideEffect.effect` gains `'conf-rev-not-raised'`, `ReportWarning` gains the `revision-not-raised` code, `ExtractWarning` gains `conf-rev-not-raised`, and `KeptAttributeReason` gains `revision-not-raised`. An exhaustive `switch` over any of them stops compiling until it handles the new member.
- `extract.ied` no longer refuses an affected control whose `confRev` would pass `4294967295` when raised (one stating none has nothing to raise, with no warning): the copy keeps the counter as the source holds it and the result warns (`conf-rev-not-raised`). The extraction goes on.
- A raise of a name plate revision that would pass `INT32` (`paramRev`, `valRev`), written without a bound before, is no longer written (see Added).

### Removed

- **Breaking: the errors `EXTRACTION_CONF_REV_INVALID` (`SCL2007`) and `EXTRACTION_CONF_REV_OVERFLOW` (`SCL2008`) are removed.** `extract.ied` no longer throws when an affected control's `confRev` cannot be raised: it leaves the counter and warns `conf-rev-not-raised` (see Changed). A caller catching those codes catches nothing now.
