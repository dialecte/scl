import {
	DATAFLOW_ENGINEERING_RIGHT,
	FIXED_ENGINEERING_RIGHT,
} from '@/v2019C1/constants/attribute-names.constants'

/** The file types `extract.ied` writes, in the order `exportOptions` lists them. */
export const IED_EXPORT_FILE_TYPES = ['ISD', 'CID', 'IID'] as const

/** The engineering rights under which the project may hold an IED only in part: `full` never leaves its owner. */
export const PARTIAL_ENGINEERING_RIGHTS = [
	FIXED_ENGINEERING_RIGHT,
	DATAFLOW_ENGINEERING_RIGHT,
] as const
