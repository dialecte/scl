import type { CommitRefusalSeen, Write } from './received-dataflow-ieds-test-steps.types'
import type { SclTest } from '@/v2019C1/test'

export type RenamedControlBlockTestCase = SclTest.BaseXmlTestCase & {
	/** The transactions committed before the case's own, in order. */
	setup?: Write[]
	/** The case's transaction. */
	write: Write
}

export type RefusedTestCase = RenamedControlBlockTestCase & {
	/** What the refusal says (its key, reason, IED, record). */
	seen: Partial<CommitRefusalSeen>
}

export type RefusedAndListedTestCase = RefusedTestCase & {
	/** The records the commit preview lists as left by a rename (`fixedKept`, step `renames`), by id. */
	keptByRenames: string[]
}
