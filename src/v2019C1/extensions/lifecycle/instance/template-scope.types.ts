import type { ScenarioPolicy } from '../scenario-policy.types'
import type { Scl } from '@/v2019C1/config'
import type { LifecycleVerb } from '@/v2019C1/extensions/lifecycle/contract.types'
import type { Refused } from '@/v2019C1/extensions/lifecycle/refusal.types'
import type * as Core from '@dialecte/core'

/** The verbs of a template update whose scope a `targetInstance` narrows. */
export type ScopeVerb = Extract<LifecycleVerb, 'fsd' | 'asd' | 'ssd'>

/** The tags that hold a primary (a function or an application) below the file root: the levels a target may name. */
export type ScopeContainerTag = Exclude<
	Scl.AncestorsOf<'Function'> | Scl.AncestorsOf<'Application'>,
	Scl.RootElementOf
>

/** A root of a scope, by its tag and its record id: a read of it needs both. */
export type ScopeRoot = Scl.Ref<Scl.ElementsOf>

/**
 * The instances a template update or report reaches, as plain data:
 *  - `whole`: every matched instance, the target is not read;
 *  - `within`: what lies under the listed roots, each root counting as its own chain;
 *  - `instance`: one primary instance, with (asd) every function it composes.
 */
export type TemplateScope =
	| { kind: 'whole' }
	| { kind: 'within'; roots: readonly ScopeRoot[] }
	| { kind: 'instance'; root: ScopeRoot; composes: 'all' }

/**
 * The instances an ssd update or report reaches, the frames (the levels the unit sits on) and the primaries
 * (applications and functions) each on their own:
 *  - an entry's scope reaches both alike;
 *  - the instances one operation owns (an IED's specification, one frame of the update of each) name theirs: the frames
 *    and the primaries listed, and what lies under them, no frame above them pulled in. `owned` lists those primaries.
 */
export type SsdTemplateScope = {
	frames: TemplateScope
	primaries: TemplateScope
	owned?: readonly Scl.Ref<Scl.ElementsOf>[]
}

/**
 * A target that holds no instance of the template: `no-instance` for a container with none under it, `not-an-instance`
 * for a function, subfunction or application that is not, and is not inside, one.
 */
export type ScopeMiss = { kind: 'miss'; reason: 'no-instance' | 'not-an-instance' }

/** What a run remembers of the records it climbed, keyed `<scope key>|<record id>`: one run, one cache. */
export type ScopeCache = Map<string, boolean>

export type ResolveTemplateScopeParams = {
	verb: ScopeVerb
	/** The source element the update reconciles from: its tag says which tag an instance of it holds. */
	ref: Scl.Ref<Scl.ElementsOf> | undefined
	/** The element the consumer started from; absent = every instance. */
	targetInstance: Scl.Ref<Scl.ElementsOf> | undefined
	policy: ScenarioPolicy
	/** The operation asked for, named by the refusals. */
	operation?: string
	/** The uuid of the source element: an instance carries it as its lineage (or its own uuid, for a fork). */
	sourceUuid: string | undefined
}

/** The records a membership test climbs: any stored element record, its parent link included. */
export type ScopeRecord = Core.AnyTrackedRecord

export type IsInScopeParams = {
	scope: TemplateScope
	record: ScopeRecord
	cache: ScopeCache
}

export type ResolveTemplateScopeAnswer = TemplateScope | ScopeMiss | Refused

export type ScopeWithinParams = { roots: readonly ScopeRoot[] }

export type ScopeOfInstanceParams = { record: { tagName: string; id: string } }

export type ScopeOfOwnedParams = {
	frames: readonly { tagName: string; id?: string }[]
	primaries: readonly Scl.Ref<Scl.ElementsOf>[]
}

export type SsdScopeOfParams = { scope: TemplateScope }

/** What a scope's membership test keys on: the root ids, sorted. */
export type ScopeRootIds = ReadonlySet<string>

export type FindScopeRootsParams = {
	scope: TemplateScope
}

export type ReadParentParams = { record: ScopeRecord }

export type IsInstanceOfParams = {
	record: ScopeRecord
	matchKey: ResolveTemplateScopeParams['policy']['matchKey']
	sourceUuid: string | undefined
}
