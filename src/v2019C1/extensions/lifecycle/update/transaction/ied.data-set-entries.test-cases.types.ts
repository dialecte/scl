import type { SclTest } from '@/v2019C1/test'

export type DataSetEntriesCase = SclTest.BaseXmlTestCase & {
	/** The version the IED was placed from, given as the base; absent: no base. */
	baseXml?: string
	/** What the report lists of the entries, each `<change> <reason or ->`, sorted. */
	expectedEntries: string[]
	/** Every decision group skipped, in place of each at its suggested action. */
	skipEveryGroup?: boolean
	/** The warnings `data-set-entries-removed` the report lists, each `<code> <reason>`; absent: none. */
	expectedWarnings?: string[]
}
