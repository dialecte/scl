import type { Scl } from '@/v2019C1/config'
import type { ParamRevPlan } from '@/v2019C1/extensions/dataflow/transaction/param-rev.types'

/** The revisions to write, and the records written already by id (a record staged by the transaction or an earlier step). */
export type ParamRevOperationsParams = {
	raises: readonly ParamRevPlan[]
	pending: ReadonlyMap<string, Scl.RawRecord<Scl.ElementsOf>>
}

/** One level of a name plate revision below a logical node: the tag, and the `name` it takes (a `Val` takes none). */
export type RevisionLevel = { tagName: 'DOI' | 'DAI' | 'Val'; name?: string }

/** A record as the commit holds it, whatever its tag. */
export type Raw = Scl.RawRecord<Scl.ElementsOf>
