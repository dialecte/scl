import { SCL_FILE_TYPE_BY_EXTENSION } from '@/v2019C1/extensions/lifecycle/source-file-type.constants'

import type { ReportTarget } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclFileExtension } from '@/v2019C1/extensions/lifecycle/source-file-type.types'
import type { SclFileType } from '@/v2019C1/extensions/reference/transaction'

/** Every field of a report's target, in the order a report applied to another target is told apart. */
const REPORT_TARGET_FIELD_ORDER = {
	document: true,
	source: true,
	base: true,
	verb: true,
	ref: true,
	anchor: true,
	scenario: true,
	targetInstance: true,
	fileType: true,
	collisions: true,
	connectionLandings: true,
	leftOut: true,
} as const satisfies Record<keyof ReportTarget, true>

/** The fields of a report's target, in the order a report applied to another target is told apart. */
export const REPORT_TARGET_FIELDS = Object.keys(REPORT_TARGET_FIELD_ORDER) as (keyof ReportTarget)[]

/** The source extensions an IED is placed from: an ISD, an ICD, an IID, or an SCD (`.scd`, `.xml`, or no extension). */
export const IED_SOURCE_EXTENSIONS: ReadonlySet<SclFileExtension> = new Set<SclFileExtension>([
	'.isd',
	'.icd',
	'.iid',
	'.scd',
	'.xml',
	'',
])

/** The types of file a substation template (`verb: 'ssd'`) is placed from: an SSD, or an SCD. */
export const SSD_TEMPLATE_FILE_TYPES = ['SSD', 'SCD'] as const satisfies readonly SclFileType[]

/** The source extensions a substation template is placed from: those naming one of {@link SSD_TEMPLATE_FILE_TYPES}. */
export const SSD_SOURCE_EXTENSIONS: ReadonlySet<SclFileExtension> = new Set(
	(Object.keys(SCL_FILE_TYPE_BY_EXTENSION) as SclFileExtension[]).filter(
		function namesSsdTemplateType(extension) {
			return (SSD_TEMPLATE_FILE_TYPES as readonly SclFileType[]).includes(
				SCL_FILE_TYPE_BY_EXTENSION[extension],
			)
		},
	),
)
