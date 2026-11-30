### Added

- The report of a substation template (`verb: 'ssd'`) placed for the first time lists the IEDs of the file the LNodes it adds are bound to (`boundIeds`; an LNode of a level above the scope carries none): one `ReportInstance` per IED, after the frame and the primaries, with no `rootRef`, its group adding the IED with what its connections add to the project's `Communication` as companions, on the fast track. The ssd target takes `collisions` (`'number'` by default): under `'refuse'` a carried IED whose name the project holds waits for a name (`needsName`) and the report needs decisions. An LNode such an IED implements, by any tie `boundIeds` reports (its `lnUuid`, its data's mapped uuid, or its name path), depends on the IED's group; one only specified on it waits for nothing. An update lists none.
- `ReportInstance.inputProposals` (type `InputProposal`): on a carried IED, each input (`ExtRef`) naming an IED the placement does not carry (one the file holds for another unit included) whose names name an element of the project, with those elements (`candidates`). Offered, never bound; an input naming nothing in the project is not listed.
- `Resolution.inputProposals` (type `InputProposals`): `'none'` (default), `'all'`, or a map from a proposed input's record id to the element chosen. `report` refuses a map naming an input it does not propose, or an element it does not offer for it, with the new error `INPUT_PROPOSAL_NOT_OFFERED` (`SCL2020`). Binding is not written yet.
- `SSD_TEMPLATE_FILE_TYPES` (`['SSD', 'SCD']`): the types of file a substation template is placed from. The report of an ssd source records it in `report.target.fileType`.

### Changed

- The `ssd` verb (`report` and `apply`) accepts only an SSD or an SCD source: `.ssd`, `.scd`, `.xml` or no extension (an SCD). Another extension (`.fsd`, `.asd`, `.isd`, `.icd`, `.iid`) is refused with `OPTION_NOT_AVAILABLE` (`meta: { option: 'sourceExtension', value }`).
- A fork (`scenario: 'fork'`) of a substation scope whose own LNodes are bound to IEDs (an LNode of a level above the scope, or of a unit left out, not counted) is refused with `OPTION_NOT_AVAILABLE` (`meta: { option: 'scenario', value: 'fork' }`), the detail naming the IEDs.
- `presentationScope({ verb: 'ssd' })` includes `IED` and `Communication` beside `DataTypeTemplates`, and omits nothing.
