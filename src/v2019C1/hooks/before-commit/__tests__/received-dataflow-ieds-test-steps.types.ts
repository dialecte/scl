import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

/** A write of the transaction, before its commit. */
export type Write = (tx: Scl.Transaction) => Promise<void>

/** A case writing in a document, then committing. */
export type WriteTestCase = SclTest.BaseXmlTestCase & { write: Write }

/** A case the commit must refuse: the refusal's reason and the record it names. */
export type RefusedTestCase = WriteTestCase & {
	reason: string
	record: { tagName: string; id?: string }
}

/** What a refused commit says: its key, and the reason, the IED's name and the record in its meta. */
export type CommitRefusalSeen = {
	key: string | undefined
	reason: unknown
	ied: string | undefined
	record: { tagName?: string; id?: string } | undefined
}
