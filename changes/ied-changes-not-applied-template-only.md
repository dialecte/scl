### Fixed

- `ied-changes-not-applied` lists in `changes` only what the template changes in the IED copy the update leaves as it is: an element the project added to the copy (its own `MinRequestedSCDFile` entry, say) is no longer listed, and a copy that differs from the template only by such elements is no longer warned.
