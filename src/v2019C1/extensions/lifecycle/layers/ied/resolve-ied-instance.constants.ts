import type { SclFileType } from '@/v2019C1/extensions/reference/transaction'

/** The files an IED of the project is updated from: a template ISD, a device's ICD. */
export const UPDATED_IED_FILE_TYPES: ReadonlySet<SclFileType> = new Set<SclFileType>(['ISD', 'ICD'])

/**
 * The files an update may start from the IED the consumer names when no lineage of the project names the source's IED
 * (a file without uuids, imported anew): a device's ICD. The IED started from is a real IED carrying a lineage whose own
 * source files list a file of the source's type.
 */
export const STARTED_FROM_FILE_TYPES: ReadonlySet<SclFileType> = new Set<SclFileType>(['ICD'])

/** The open documents a fork of another version of their file updates the IED of: an ISD, an ICD. */
export const FORKED_FILE_TYPES: ReadonlySet<SclFileType> = new Set<SclFileType>(['ISD', 'ICD'])

/**
 * The files an update of an IED of a project forks from, the consumer naming the IED (`targetInstance`): an IID, the
 * file of one IED of a project. It is checked to be that IED (see `checkIidUpdateTarget`).
 */
export const PROJECT_FORK_FILE_TYPES: ReadonlySet<SclFileType> = new Set<SclFileType>(['IID'])
