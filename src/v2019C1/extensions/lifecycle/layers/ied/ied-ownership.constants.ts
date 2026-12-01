import type { SclFileType } from '@/v2019C1/extensions/reference/transaction'

/**
 * The files whose IED the project takes as its own when it places it: an IID, a device's configuration that carries no
 * engineering right (a right moves between projects only by a system exchange file).
 */
export const OWNERSHIP_TAKEN_FILE_TYPES: ReadonlySet<SclFileType> = new Set<SclFileType>(['IID'])
