import type { SclTest } from '@/v2019C1/test'

export type OwnershipCase = SclTest.BaseXmlTestCase & {
	/** The name the source file is imported under: its extension is the type of file the source is. */
	sourceFileName: string
	/** The IED of the source, by name; the only IED of the file when absent. */
	sourceIed?: string
	/** The IED of the project the update starts from, by name or record id. */
	updates: string
	/** The groups listed, `<change> <tag>`, each with `<owners> [! <flags>]` or `none`. */
	expected: string[]
	/** Every changed node with an ownership, `<change> <tag>: <ownership>`, sorted. */
	expectedNodes: string[]
}

export type ForkCase = SclTest.BaseXmlTestCase & {
	/** The name of the IED the other version holds. */
	sourceIed: string
	expected: string[]
}
