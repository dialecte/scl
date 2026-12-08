import type { SclTest } from '@/v2019C1/test'

export type DeletedDataConfRevCase = SclTest.BaseXmlTestCase & {
	/** The control blocks the report warns of: `<code> <tag> <value> <refusal>`. */
	expectedWarnings: string[]
}
