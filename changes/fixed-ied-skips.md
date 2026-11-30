### Changed

- **An IED with the fix engineering right is never written by the engine's cascades.** A record inside an IED whose `engRight` is `fix` is left as it is when a change elsewhere would write it, and listed where that path lists its effects (`kept: 'eng-right-fix'`):
  - deleting a publisher (an IED, access point, logical device, logical node or control block) no longer clears or deletes the inputs, controls, key servers or registrations naming it inside a fix IED; `DeleteCascade.fixedKept` lists them, and an IED update's removal `sideEffects` list them with `kept`;
  - renaming an element no longer rewrites the names a reference inside a fix IED gives (not listed yet: a hook has no list);
  - an edit of a subnetwork or connected access point no longer stamps a fix IED's `MinRequestedSCDFiles` (not listed yet, same reason);
  - an IED update (`update.ied`) no longer clears the control block of a fix IED's input, nor offers its references to deleted data as decisions (removed or retyped data alike): the deleting group's `sideEffects` and `report.otherIedImpacts` list them with `kept: 'eng-right-fix'` (new optional field of `OtherIedImpact` and `RemovalSideEffect`), and they make no group wait for a decision.
    A fix IED's references may so keep naming what was removed or renamed. Deleting a fix IED as a whole is unchanged. A transaction's cascades read which IEDs hold the fix right once, and again after the transaction changes an IED's `engRight`.
