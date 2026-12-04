import type { SclTest } from '@/v2019C1/test'

export type DataSetEntriesCase = SclTest.BaseXmlTestCase & {
	/** The version the IED was placed from, given as the base; absent: no base. */
	baseXml?: string
	/** What the report lists of the entries, each `<change> <reason or ->`, sorted. */
	expectedEntries: string[]
}
