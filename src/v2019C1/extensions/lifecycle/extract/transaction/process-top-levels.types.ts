import type { Scl } from '@/v2019C1/config'

/** The highest level of a process part: a substation, a line or a process. */
export type ProcessTopLevel = Scl.Ref<'Substation' | 'Line' | 'Process'>
