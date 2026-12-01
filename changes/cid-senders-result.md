### Added

- **`extract.ied` lists the sending IEDs a CID adds.** Its result gains `senders: CidSenderAdded[]`. A CID with `interactingIeds: 'publishers'` lists each sending IED it holds besides the selected IED, in document order: `{ ied, name, controlBlocks, logicalNodes }`. The refs name the source's records. The control blocks and logical nodes are those the file carries, each in document order. Each sender is written with `engRight="fix"`. A caller can now list everything a CID adds (`senders`) beside what it removes or changes (`warnings`).
  - The list is empty for an ISD, an IID and a CID with `interactingIeds: 'none'`.
  - The type `CidSenderAdded` is exported.
  - Code that compares the whole result of `extract.ied` with `toEqual` needs the new field.
