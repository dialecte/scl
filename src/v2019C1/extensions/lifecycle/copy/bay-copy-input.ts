import type { BayCopyInput } from './copy.types'
import type { LifecycleTarget } from '@/v2019C1/extensions/lifecycle/contract.types'

/** Whether a target is the copy of a Bay: an ssd copy whose root is a Bay (any other root is refused by the fit check). */
export function isBayCopyInput(target: LifecycleTarget): target is LifecycleTarget & BayCopyInput {
	return target.verb === 'ssd' && target.scenario === 'copy' && target.ref.tagName === 'Bay'
}
