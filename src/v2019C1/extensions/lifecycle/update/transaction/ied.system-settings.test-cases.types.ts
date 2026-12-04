import type { SclTest } from '@/v2019C1/test'

export type SettingsCase = SclTest.BaseXmlTestCase & {
	/** The version the IED was placed from, given as the base; absent: no base. */
	baseXml?: string
	/** What the report keeps, each `<tag> <attribute or text> <reason>`, sorted. */
	expectedKept: string[]
}

/** A case reading the text changes the report lists, each `<tag> <before>→<after>`, sorted. */
export type RevisionCase = SettingsCase & { expectedTextChanges: string[] }
