import type { Config, Scl } from '@/v2019C1/config'
import type { VariantSelection } from '@/v2019C1/extensions/lifecycle/layers/application/variant-selection.types'
import type { TemplateLevel } from '@/v2019C1/extensions/lifecycle/layers/topology'
import type { DecisionMappings } from '@/v2019C1/extensions/lifecycle/mapping'
import type {
	SourcePairingReads,
	StoredRef,
} from '@/v2019C1/extensions/lifecycle/mapping/mapping.types'
import type { MatchKey } from '@/v2019C1/extensions/lifecycle/scenario-policy.types'
import type { RedirectMapping } from '@/v2019C1/extensions/reference/transaction/apply-uuid-remap.types'
import type * as Core from '@dialecte/core'
import type { AnyTrackedRecord, AnyTreeRecord } from '@dialecte/core'

/** A category or sub-category a link of the template application names, with the chain of categories holding it. */
export type LinkedCategory = {
	uuid: string
	/** From the category down to the element itself. */
	chain: StoredRef[]
}

/** A function the template application composes, and the categories classifying it. */
export type ComposedFunctionCategories = {
	uuid: string
	/** The record ids of the application's references to it: what a selection of variants may leave out. */
	referenceIds: readonly string[]
	/** The categories classifying it or its subfunctions, as the function layer reads them. */
	categories: Scl.Ref<Scl.ElementsOf>[]
}

/** The uuid and name a category or sub-category the application's links name holds in the template. */
export type CategoryIdentity = { uuid: string; name: string }

/** What the template application's category links name, read once for every instance. */
export type CategoryLinks = {
	named: LinkedCategory[]
	/** The categories the named elements sit in or are. */
	namedRoots: StoredRef[]
	/** The uuid and name of each category on a chain of `named`, by record id. */
	identities: ReadonlyMap<string, CategoryIdentity>
	/** The record ids of the application's links, by the uuid of the category each names. */
	linkIdsByUuid: ReadonlyMap<string, readonly string[]>
	/** The record ids of the application's references to each function it composes, by the function's uuid. */
	functionReferenceIds: ReadonlyMap<string, readonly string[]>
	/** The uuids of the functions the application composes, in the order it names them. */
	functionUuids: readonly string[]
	/** The functions the template composes, with their categories: empty until `readComposedFunctionCategories`. */
	functions: ComposedFunctionCategories[]
	/** What pairing the categories with an instance's read of the template: read once for every instance. */
	sourceReads: SourcePairingReads
}

export type ReadCategoryLinksParams = {
	applicationRef: Scl.Ref<'Application'>
}

export type ReadComposedFunctionCategoriesParams = {
	links: CategoryLinks
}

export type ResolveCategoryLinkRedirectsParams = {
	sourceQuery: Core.Query<Config>
	links: CategoryLinks
	/** The instance of the application. */
	instance: AnyTrackedRecord
	matchKey: MatchKey
	decisionMappings?: DecisionMappings
	/** The template's levels, read once per operation: see `readTemplateLevels`. */
	templateLevels: readonly TemplateLevel[]
	/** What the instance's selection of functional variants leaves out of the template. */
	selection?: VariantSelection
}

/** Where the categories the links name land for one instance. */
export type CategoryLinkRedirects = {
	redirectMappings: RedirectMapping[]
	/** The template's links to a category only a left-out function classifies that landed on nothing: not compared. */
	setAsideLinkIds: ReadonlySet<string>
	/** The instance's own links standing in their place: kept, never listed as removed. */
	keptInstanceLinkIds: ReadonlySet<string>
}

export type RedirectLinkedCategoriesParams = {
	links: CategoryLinks
	/** The project category each named category lands on, by the record id of the named category. */
	targets: ReadonlyMap<string, Scl.Ref<Scl.ElementsOf>>
	matchKey: MatchKey
}

export type FlattenedTree = readonly AnyTreeRecord[]
