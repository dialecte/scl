### Changed

- **Breaking:** an IED update given the version the IED was placed from compares values by what they mean. When the project and the newer version both add the same setting, they meet as one conflict (kept `changed-on-both-sides`, undecided until `takeOver` or `keep` names it): `apply` without decisions used to succeed and write a second numbered data attribute instance, and now refuses with `DECISION_REQUIRED`.
- A setting the project left to its type default (deleted, or holding the default) takes the newer version's change without asking (it was listed `deleted-but-changed`); one the newer version drops to a default equal to what the base held keeps the project's value, listed `project-change` when it differs and not listed when it does not.
- A value of a setting group the project holds per group where the base and the newer version give one value to every group is compared group by group: written where the project left it as delivered, kept as `project-change` or a conflict otherwise.
- An object reference value is equal when it matches as written or in the project's names: a reference the project renamed the IED under is not listed, and the newer version's change is written in the project's names.
- `ValueTypes` (read by `readValueTypes`) gains `defaults`, the default values of each data attribute.
