import type { ProcessSection } from './process-section.types'
import type {
	LogicalNodeIndex,
	MappedLNode,
} from '@/v2019C1/extensions/reference/query/resolve/resolve-mapped-lnodes.types'

/** What `mappedDataSourceOf` reads the `DOS`, `SDS` and `DAS` of the process section from. */
export type MappedDataSourceParams = {
	section: ProcessSection
	index: LogicalNodeIndex
	/** The logical node each LNode of the section is mapped to as a whole. */
	mapped: ReadonlyMap<string, MappedLNode>
}
