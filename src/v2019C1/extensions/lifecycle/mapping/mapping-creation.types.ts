import type { ReportMapping } from './mapping.types'
import type { LifecycleTarget } from '@/v2019C1/extensions/lifecycle/contract.types'
import type { FunctionSatelliteContainer } from '@/v2019C1/extensions/lifecycle/layers/function/satellites.types'

/** Which rows of a copy create nothing, by verb: the shared elements of the tags given, or the level rows. */
export type CopyCreatesNone = {
	fsd: { kind: 'shared'; tagNames: readonly FunctionSatelliteContainer[] }
	asd: { kind: 'level' }
}

export type CopyCreatesNoneParams = {
	scenario: LifecycleTarget['scenario']
	verb: LifecycleTarget['verb']
	mapping: Pick<ReportMapping, 'kind' | 'tagName'>
}
