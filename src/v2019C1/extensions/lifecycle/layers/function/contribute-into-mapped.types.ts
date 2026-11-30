import type { Scl } from '@/v2019C1/config'
import type { ContributionParams } from '@/v2019C1/extensions/lifecycle/engine/contribute.types'
import type { ResolvedMapping } from '@/v2019C1/extensions/lifecycle/mapping'

export type ContributeIntoMappedParams<GenericTag extends Scl.ElementsOf> = Omit<
	ContributionParams,
	'source' | 'target'
> & {
	/** The shared source element. */
	source: Scl.Ref<GenericTag> & { id: string }
	/** Where it lands, resolved before the operation wrote anything: see `resolveMapping`. */
	resolved: ResolvedMapping | undefined
	/** The element the operation already placed it on (a category classifying two functions of it): mapped no more. */
	target?: Scl.Ref<GenericTag>
}
