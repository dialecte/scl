### Added

- A Bay copy carries IEDs: `copiedIeds` on a `verb: 'ssd'`, `scenario: 'copy'` target names the IEDs the Bay alone uses (`full` in `boundIeds`), copied with it as one set through the IED copy, the copied LNodes bound to the copies. An IED shared with another Bay, or bound to nothing of the Bay, is refused with `OPTION_NOT_AVAILABLE` (`reason: 'ied-shared'` / `'ied-not-bound'`, `{ option: 'copiedIeds', value }`). The LNodes of an IED left out are released as before.

### Fixed

- Copying a Bay whose Application composes a Function from outside the Bay (on the level the Bay sits on) no longer writes that Function under the copied Bay: it lands on the level the Bay is pasted under, named where it lands, so the copied Bay holds no second Function of the same name.
