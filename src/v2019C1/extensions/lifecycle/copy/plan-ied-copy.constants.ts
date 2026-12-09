import type { ReferenceFamily } from '@/v2019C1/extensions/lifecycle/layers/reference-closure/reference-closure.types'

/**
 * The families of references to other IEDs a copy's consumer decides, each as a group `outside-references:<family>`:
 * the links the copy keeps with the IEDs of the project, or drops. The other families are decided by the copy itself.
 */
export const DECIDED_IED_FAMILIES = [
	'input',
	'output',
] as const satisfies readonly ReferenceFamily[]
