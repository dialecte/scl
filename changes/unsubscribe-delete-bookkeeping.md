### Added

- Deleting inputs or publisher control blocks now removes registrations and clears supervision values for subscriptions
  that ended, without duplicating work already staged by another transaction operation. Supervision values in
  subscribers with `engRight="fix"` are kept. The named commit pass shares one IED-section read for its before/after
  views and compares only touched input bindings.
