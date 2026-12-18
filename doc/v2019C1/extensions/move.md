# Move

Move an element within its document through the same review as a template merge: report the move, let the person
rename it at its new parent, then write it. `tx.lifecycle.reportMove` reports, `tx.lifecycle.applyMove` writes; the
commit follows the move (paths, references, terminals, wrappers) as it does for any `tx.any.move`.

```ts
// 1. the report, in a transaction of its own that is discarded (core keeps no savepoint)
let report: MoveReport | undefined
const review = await doc.prepare(async (tx) => {
	report = await tx.lifecycle.reportMove({ ref, parent })
})
review.discard()
if (!report || report.refusals.length > 0 || report.nothingToMove) return showRefusals(report)

// 2. the move written, the name the person chose (or the proposed one), then the commit preview for Confirm
let preview: CommitPrune | undefined
const prepared = await doc.prepare(async (tx) => {
	await tx.lifecycle.applyMove({ ref, parent, rename: { name: chosenName } })
	preview = await tx.cleanUp.commitPrune()
})
if (await confirmed(preview)) await prepared.commit()
else prepared.discard()
```

## An Application and the Functions it composes

An Application composes Functions by reference, and they sit elsewhere in the structure: moving it moves them with it, in
the same transaction. Each Function lands where a copy lands it: the level its source level mirrors under the new parent
(`decisionMappings` takes the consumer's choice of a level, as a copy does), every Function under the parent itself when
that is a Line or a Process. The Application's own level is one of the levels mirrored, so a Function below it follows
the mirror of its own level. A Function another Application also composes, or one of whose SubFunctions another Application composes, stays where it is (the other Application names
it by uuid, which a move keeps), and so does a Function already where it would land; a reference naming a SubFunction
stays with its Function. A choice of a level is judged as a copy judges it (a level to create is `OPTION_NOT_AVAILABLE`). An element moved under the parent it has carries nothing. The roles allocating a Function stay
where they are, their reference follows the Function's new path.

`reportMove` lists them in `move.followers` (the Function, where from and to, the records it carries, the key it
shares there) and `move.staying` (the Function and the Applications sharing it); `summary.moved` counts the element and
its followers, `subtreeSize` the records of the whole move. A level the Functions land on that waits on a choice is the
refusal `MAPPING_UNDECIDED`. `applyMove` moves the Functions after the Application, a taken name numbered, no `rename`.

## `reportMove`

`tx.lifecycle.reportMove({ ref, parent, before? })` stages the move in its transaction, which must hold nothing staged
(`ASSERTION_FAILED` otherwise), and returns a `MoveReport`: a `DiffReport` a merge review renders as it is, with

- one instance (`rootRef` the element, `title` its name, or its tag when it has none, `linked: false`, `upToDate: false`:
  only a report with nothing to move is up to date), whose `tree` is one `moved` node (`instanceRef`, `sourceRef`
  and `appliedRef` the element itself, `movedFrom`, `movedTo`, no children) and one group (`change: 'moved'`,
  `suggestedAction: 'accept'`, the element's `editableAttributes`); `summary.moved` is 1, `mappings` and
  `templateInstances` are empty;
- `move`: the `element`, `from`, `to`, `subtreeSize` (the records it carries, itself included, a `Private` wrapper left
  out), `followingReferences` (the references whose uuid, path or names the commit rewrites to follow it, those it clears
  left out; an address only carried along with its control block is not one),
  `reordered: true` when it only changes place among its parent's children, and `keyTaken` when a sibling at the new
  parent holds its key (its name): the `constraint`, the key's `values` the element holds, `takenBy` (the sibling) and
  the `proposed` values of its editable fields, numbered as `tx.lifecycle.makeUnique` numbers (`{ name: 'F1' }` ->
  `{ name: 'F1_1' }`) — the shape a copy's report gives (`KeyTaken`). A key taken sets `needsDecisions`; it is never a
  refusal;
- `refusals`: every reason the move cannot be written, each with the `key`, `code`, `meta` and `detail` of its error:
  core's refusal of the anchors (`INVALID_PARENT_CHILD`, `MAX_OCCURRENCES_REACHED`, `MOVE_INTO_OWN_SUBTREE`,
  `MOVE_BEFORE_NOT_SIBLING`, `PROTECTED_ROOT`, `ELEMENT_NOT_FOUND` for the element or the parent; nothing staged, no
  instance), a move the commit does not follow (`MOVE_NOT_FOLLOWED`), a uuid reference the move leaves that cannot be
  named coherently (`REFERENCE_INCOHERENT`), and a key none of whose fields can be changed shared at the new parent
  (`IDENTITY_COLLISION`);
- `nothingToMove: true`, and nothing else, when the element already sits where it is asked to go.

What the commit removes beside the move is not in the report: the commit preview after `applyMove` lists it
(`tx.cleanUp.commitPrune`), the same as in the report's own transaction.

## `applyMove`

`tx.lifecycle.applyMove({ ref, parent, before?, rename? })` moves the element (core's refusal of the anchors thrown as
the report lists it: `INVALID_PARENT_CHILD`, `MAX_OCCURRENCES_REACHED`, `MOVE_INTO_OWN_SUBTREE`, `MOVE_BEFORE_NOT_SIBLING`,
`PROTECTED_ROOT`, `ELEMENT_NOT_FOUND`), refuses an `IDENTITY_COLLISION` at its new
parent, then writes the editable attributes `rename` gives (the others are ignored); a name taken there, typed or not,
is numbered, so without a `rename` the name the report proposed is written. It returns the moved record. A move the
commit does not follow (`MOVE_NOT_FOLLOWED`) and a uuid reference that cannot be named coherently
(`REFERENCE_INCOHERENT`) are refused at the commit, as the report listed them.
