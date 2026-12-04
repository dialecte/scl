import type { Config, Scl } from '@/v2019C1/config'
import type { RefTagName } from '@/v2019C1/extensions/reference'
import type * as Core from '@dialecte/core'
import type { OmitEntry } from '@dialecte/core'

/** Resolves the target-side parent ref an element should be cloned under. */
export type ResolveTargetParent = (ref: Scl.Ref<Scl.ElementsOf>) => Promise<Scl.Ref<Scl.ElementsOf>>

// DESCENDANTS guarantees scopeRef is an ancestor of every derived refTagName.
// TypeScript cannot verify runtime-derived descendant constraints; cast once.
export type CloneRefsFn = (
	tx: Core.Transaction<Config>,
	params: {
		sourceQuery: Core.Query<Config>
		scopeRef: Scl.Ref<Scl.ElementsOf>
		refTagName: RefTagName
		targetTagName: Scl.ElementsOf
		resolveTargetParent: ResolveTargetParent
		alreadyCloned?: ReadonlySet<string>
		omit?: OmitEntry<Config>[]
		leaveOut?: ReadonlySet<string>
	},
) => Promise<Scl.CloneMapping[]>
