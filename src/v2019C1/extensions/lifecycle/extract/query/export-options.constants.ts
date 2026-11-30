/** The file types `extract.ied` writes, in the order `exportOptions` lists them. */
export const IED_EXPORT_FILE_TYPES = ['ISD', 'CID', 'IID'] as const

/** The engineering rights under which the project may hold an IED only in part: `full` never leaves its owner. */
export const PARTIAL_ENGINEERING_RIGHTS = ['fix', 'dataflow'] as const
