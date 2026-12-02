import { ENGINEERING_RIGHT_ATTRIBUTE } from '@/v2019C1/constants/attribute-names.constants'
import { PARTIAL_ENGINEERING_RIGHTS } from '@/v2019C1/extensions/lifecycle/extract/query/export-options.constants'
import { refuse } from '@/v2019C1/extensions/lifecycle/refusal'
import { readAttribute } from '@/v2019C1/helpers'

import type { FrozenIedParams } from './frozen-ied.types'
import type { Refused } from '@/v2019C1/extensions/lifecycle/refusal.types'

/**
 * The refusal of an update of an IED whose engineering right freezes its data model in this project, with
 * `OPTION_NOT_AVAILABLE` (reason `ied-frozen`, `meta: { option: 'engRight', value }`): only the project holding the `full`
 * right changes it. `fix`: a referenced IED, never changed here. `dataflow`: in the project that received it, only data
 * flow may be added; in the project that handed it out, nothing changes until it comes back. A new device file
 * replaces the data model, so neither project takes it. `undefined` for an IED with the `full` right (stated or by
 * default).
 */
export function checkFrozenIed(params: FrozenIedParams): Refused | undefined {
	const { instance, operation } = params
	const value = readAttribute({
		record: instance,
		name: ENGINEERING_RIGHT_ATTRIBUTE,
		defaults: 'none',
	})
	const frozen = PARTIAL_ENGINEERING_RIGHTS.find(function isRight(right) {
		return right === value
	})
	if (!frozen) return undefined
	return refuse({
		code: 'OPTION_NOT_AVAILABLE',
		reason: 'ied-frozen',
		meta: { option: ENGINEERING_RIGHT_ATTRIBUTE, value: frozen },
		detail: `${operation}: the IED holds the ${frozen} engineering right: its data model is frozen in this project, only the project with the full right updates it`,
	})
}
