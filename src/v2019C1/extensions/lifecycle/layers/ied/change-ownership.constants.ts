import type { SclFileType } from '@/v2019C1/extensions/reference/transaction'

/** The files of an IED's own tool: the limits on what that tool may change are told for an update from one. */
export const IED_TOOL_FILE_TYPES: ReadonlySet<SclFileType | undefined> = new Set(['ICD', 'IID'])
