import type { SclTest } from '@/v2019C1/test'

/** One verb of the dataflow extension on a fixture, and the revisions it raises or does not. */
export type RevisionOverflowCase = SclTest.BaseXmlTestCase & {
	/** The ExtRef the verb is given, by its `dev:db-id`. */
	extRef: string
	/** The parameter revisions raised, each `<val db-id> <from>→<to>`, sorted. */
	expectedRaised: string[]
	/** The parameter revisions it does not raise, each `<val db-id> <value> <refusal>`, sorted. */
	expectedNotRaised: string[]
	/** The control blocks whose counter a cleanup leaves as it is, each `<db-id> <value> <refusal>`, sorted; absent: none. */
	expectedConfRevsNotRaised?: string[]
}
