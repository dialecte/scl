import type { SclTest } from '@/v2019C1/test'

export type RevisionOverflowCase = SclTest.BaseXmlTestCase & {
	/** What the report keeps of the project's, each `<tag> text <reason>`, sorted. */
	expectedKept: string[]
	/** The text the report lists as written, each `<tag> <before>→<after>`, sorted. */
	expectedTextChanges: string[]
	/** The revisions the update does not raise, each `<code> <attribute> <value> <refusal>`, sorted. */
	expectedWarnings: string[]
}
