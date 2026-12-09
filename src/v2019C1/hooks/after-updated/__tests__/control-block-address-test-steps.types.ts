import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

/** A write of a transaction, before its commit. */
export type Write = (tx: Scl.Transaction) => Promise<void>

/** The GSE and SMV tags an address of a control block takes. */
export type AddressTagName = 'GSE' | 'SMV'

/**
 * A case writing in a document by transactions: each step but the last is committed; the last one is inspected before
 * its commit (what it stages, what the preview lists as not followed), then committed.
 */
export type ControlBlockAddressTestCase = SclTest.BaseXmlTestCase & {
	/** The transactions in order, the first ones creating the addresses by names, the last one renaming. */
	steps: Write[]
	/** Records the last transaction writes once: the number of its staged writes by id. */
	writtenOnce?: string[]
	/** The staged updates of the last transaction by address tag. */
	stagedUpdates?: Partial<Record<AddressTagName, number>>
	/** What the commit preview lists as not followed: `<tag> <attribute> <value> <reason>`; none by default. */
	notFollowed?: string[]
}
