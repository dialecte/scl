/**
 * The uuid of the project's own file (its `Header` uuid), read once on first call; `undefined` when the `Header` gives
 * none. The IED's `MinRequestedSCDFile` entry naming that file is the project's: an update never lists nor writes it.
 */
export type ProjectFileUuid = () => Promise<string | undefined>
