### Changed

- `tx.dataflow.unsubscribe` with `cleanup: 'unused-data'` removes the unread entries of a data set of an IED received from another project with the `dataflow` right when every client of the data set is an IED of this project (registered in a control block sending it, reading it through an input, or the IED itself logging it), after the `Services` checks; each control block sending it gets its `confRev` raised as for any publisher. Until now everything of such an IED was kept (`eng-right-dataflow`).
- A data set of such an IED with a client of another project, or naming an IED the document does not hold, is kept with its entries: `KeptCleanupReason` gains `'data-set-client-of-other-project'`: a `switch` over it that names every member needs the new case.
- Its control blocks are always kept (`eng-right-dataflow`), and its data sets are never emptied: when every entry of one would go, none goes, and the entries and the data set are kept (`eng-right-dataflow`).
- An IED with the `dataflow` right that belongs to this project (its `owner` absent or naming the `Header` `id`) keeps its publisher data as before.
