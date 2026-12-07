import type { SupervisionPolicy } from '@/v2019C1/extensions/lifecycle/contract.types'
import type { SclTest } from '@/v2019C1/test'

export type SupervisionLimitsCase = SclTest.BaseXmlTestCase & {
	/** The version the IED was placed from, given as the base; absent: no base. */
	baseXml?: string
	/** The consumer's choice (`Resolution.supervision`); absent: none. */
	supervision?: SupervisionPolicy
	/** What the report lists of the logical nodes the update adds, removes or keeps, each `<change> <reason or ->`, sorted. */
	expectedSupervision: string[]
	/** The supervision warnings of the report, each `<code> <lnClass> [<maximum> <written>]`, sorted. */
	expectedWarnings: string[]
}
