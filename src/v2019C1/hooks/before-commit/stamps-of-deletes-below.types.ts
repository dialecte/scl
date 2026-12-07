import type { Scl } from '@/v2019C1/config'

/** The SubNetwork or ConnectedAP a deleted record sat in, the transaction keeping it. */
export type StampAnchor = Scl.Ref<'SubNetwork' | 'ConnectedAP'>
