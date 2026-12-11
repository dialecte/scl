import type {
	BoundLogicalNodeTypes,
	Keeps,
	NotPermittedRule,
	SupervisionPolicy,
	TakeOvers,
} from '@/v2019C1/extensions/lifecycle/contract.types'
import type { CopySource } from '@/v2019C1/extensions/lifecycle/copy/copy.types'
import type { CopyMappingScope } from '@/v2019C1/extensions/lifecycle/mapping/mapping.types'

/**
 * What the consumer's `Resolution` tells the diff, resolved once (defaults applied) and handed down as ONE object:
 *  - `boundLogicalNodeTypes` — whether a bound logical node takes the type the template gives it;
 *  - `consumerManagedTags` — the element tags a consumer creates on instances and maintains itself: an instance
 *    element of such a tag known not to be the template's is never listed as the project's own (`target-only`).
 */
export type DiffPolicy = {
	boundLogicalNodeTypes: BoundLogicalNodeTypes
	consumerManagedTags: ReadonlySet<string>
	/** The values the project keeps that the consumer takes the template's for (`Resolution.takeOver`). */
	takeOver: TakeOvers
	/** What the update does with a project edit of a part only the device may change (`Resolution.notPermitted`). */
	notPermitted: NotPermittedRule
	/** The not-permitted edits the consumer keeps (`Resolution.keep`). */
	keep: Keeps
	/** What the update does with the project's supervision logical nodes (`Resolution.supervision`); absent: follow the file. */
	supervision?: SupervisionPolicy
	/**
	 * A copy (its scenario says so), and what it reads: the document it is placed into (`same-document`: every element of
	 * it held by its uuid, its shared elements reused as its own) or another document of the project (`other-document`).
	 * Either way a reference it holds is never one the placement wrote, and it is a plain copy. Another scenario reading
	 * its own document as the source (an instantiate) keeps reading it as a template.
	 */
	copySource?: CopySource
	/**
	 * A copy inside one document, set by the verb that knows where it lands: the shared elements it reuses as its own
	 * (see `ResolveMappingParams.copy`).
	 */
	copy?: CopyMappingScope
}
