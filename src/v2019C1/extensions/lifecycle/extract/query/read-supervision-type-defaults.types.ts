import type { Scl } from '@/v2019C1/config'

/** What the type defaults of an IED's supervision are read for. */
export type ReadSupervisionTypeDefaultsParams = {
	/** The IED whose supervising logical nodes are read. */
	iedRef: Scl.Ref<'IED'>
}
