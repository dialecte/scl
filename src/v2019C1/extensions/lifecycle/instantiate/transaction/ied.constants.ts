import type { SclFileType } from '@/v2019C1/extensions/reference/transaction'

/** The files an IED is placed from: an ISD, an ICD, an IID. */
export const PLACED_IED_FILE_TYPES = ['ISD', 'ICD', 'IID'] as const satisfies readonly SclFileType[]
