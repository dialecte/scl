import type { Scl } from '@/v2019C1/config'

/** A parameter revision (`paramRev` of a name plate) raised for a parameter value written or cleared in a configuration file. */
export type ParamRevChange = {
	val: Scl.Ref<'Val'>
	from: string
	to: string
}
