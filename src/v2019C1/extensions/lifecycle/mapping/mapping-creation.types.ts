import type { ReportMapping } from './mapping.types'
import type { LifecycleTarget } from '@/v2019C1/extensions/lifecycle/contract.types'

/** Which rows of a copy create nothing, by verb: the shared elements of the tags given, or the level rows. */
export type CopyCreatesNone = {
	fsd: { kind: 'shared'; tagNames: readonly string[] }
	asd: { kind: 'level' }
}

export type CopyCreatesNoneParams = {
	scenario: LifecycleTarget['scenario']
	verb: LifecycleTarget['verb']
	mapping: Pick<ReportMapping, 'kind' | 'tagName'>
}
