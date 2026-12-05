import { readAttribute } from '@/v2019C1/helpers'

import type { ReadAttributeParams } from '@/v2019C1/helpers'

/** An attribute the record stores, `undefined` when it stores none (or stores it empty). */
export function storedAttribute(params: {
	record: ReadAttributeParams['record']
	name: string
}): string | undefined {
	return readAttribute({ ...params, defaults: 'none' }) || undefined
}
