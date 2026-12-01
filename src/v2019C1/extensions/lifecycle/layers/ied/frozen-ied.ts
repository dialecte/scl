import { ENGINEERING_RIGHT_ATTRIBUTE } from '@/v2019C1/constants/attribute-names.constants'
import { PARTIAL_ENGINEERING_RIGHTS } from '@/v2019C1/extensions/lifecycle/extract/query/export-options.constants'
import { refuse } from '@/v2019C1/extensions/lifecycle/refusal'
import { readAttribute } from '@/v2019C1/helpers'

import type { FrozenIedParams } from './frozen-ied.types'
import type { Refused } from '@/v2019C1/extensions/lifecycle/refusal.types'

/**
 * The refusal of an update of an IED frozen in this project by its engineering right, with `OPTION_NOT_AVAILABLE`
 * (reason `ied-frozen`, `meta: { option: 'engRight', value }`): `fix`, another project's IED, never changed here;
 * `dataflow`, its data flow engineered by another project until it comes back. `undefined` for an IED with the `full`
 * right (stated or by default).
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
		detail: `${operation}: the IED holds the ${frozen} engineering right, frozen in this project: it is not updated`,
	})
}
