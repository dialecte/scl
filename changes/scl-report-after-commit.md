### Fixed

- After an IED is copied (or an IID placed) in a project, the entry for this project in the IED's `MinRequestedSCDFiles` is no longer replaced behind the report's back: the report of the copy names the entry the commit leaves, never one it removed. More generally, when an entry is added beside an entry of the same project, the entry just added now survives, holding the version and revision the project already listed, the attributes it sets, and its own position in the list (before, the listed entry survived and the added one was removed).
