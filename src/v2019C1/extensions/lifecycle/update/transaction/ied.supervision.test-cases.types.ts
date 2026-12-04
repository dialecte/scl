import type { SupervisionPolicy } from '@/v2019C1/extensions/lifecycle/contract.types'
import type { SclTest } from '@/v2019C1/test'

export type SupervisionCase = SclTest.BaseXmlTestCase & {
	/** The version the IED was placed from, given as the base; absent: no base. */
	baseXml?: string
	/** The consumer's choice (`Resolution.supervision`); absent: none. */
	supervision?: SupervisionPolicy
	/** What the report lists of the supervision logical nodes, each `<change> <reason or ->`, sorted. */
	expectedSupervision: string[]
}
