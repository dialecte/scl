import { COPY_REFERENCE_GROUP_PREFIX } from '@/v2019C1/extensions/lifecycle/copy/copy.constants'
import {
	INPUT_UUID_ATTRIBUTES,
	OUTPUT_UUID_ATTRIBUTES,
	PROCESS_REFERENCE_FAMILIES,
} from '@/v2019C1/extensions/lifecycle/layers/reference-closure/reference-closure.constants'

/** The uuid attributes a kept reference keeps, per holder of a process family, read from the engine's family rows. */
export const PROCESS_HOLDERS: ReadonlyMap<string, readonly string[]> = new Map(
	Object.values(PROCESS_REFERENCE_FAMILIES).flatMap((row) =>
		row.holders.map((holder): [string, readonly string[]] => [holder, [row.uuidAttribute]]),
	),
)

/** The uuid attributes a kept input or output keeps, per group of the IED copy's references, by its id. */
export const IED_GROUP_UUIDS: ReadonlyMap<string, readonly string[]> = new Map([
	[`${COPY_REFERENCE_GROUP_PREFIX}input`, INPUT_UUID_ATTRIBUTES],
	[`${COPY_REFERENCE_GROUP_PREFIX}output`, OUTPUT_UUID_ATTRIBUTES],
])

/**
 * The attribute a line names a holder by, the first its source holds: what tells one holder from its siblings. A label
 * only, chosen by the test: the definition names no identity attribute per element, and no reference attribute fits (a
 * FunctionRef's `function` follows what it names, a copied function inside the copy).
 */
export const KEY_ATTRIBUTES = ['intAddr', 'input', 'output', 'name'] as const
