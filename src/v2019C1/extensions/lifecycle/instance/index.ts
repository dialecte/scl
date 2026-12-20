export {
	collectComposedFunctionUuids,
	findComposedFunctionRefs,
	findComposedFunctionRefsOfEach,
} from './composed-functions'
export {
	findByOwnUuid,
	findInstancesByTemplateUuid,
	findInstancesUnder,
	findInstanceUnder,
} from './find-instance'
export { findScopeRoots } from './find-scope-roots'
export { collectInstanceScope } from './instance-scope'
export {
	collectForeignReferenceIds,
	collectForeignScopes,
	foreignScopeResolver,
	pointsInto,
} from './foreign-scope'
export type { ForeignScopes, ResolveForeignScope } from './foreign-scope.types'
export { isLastReferrer } from './is-last-referrer'
export { isNamedOutside } from './named-outside'
export { carriesOwnProvenance } from './own-provenance'
export type { InstanceReader } from './instance.types'
export { resolveEntryScope } from './resolve-entry-scope'
export type { EntryScope, ResolveEntryScopeParams } from './resolve-entry-scope.types'
export {
	findComposedFunctionsInScope,
	readsApplicationOutside,
	resolveAsdInstances,
} from './resolve-asd-instances'
export type { AsdInstances, ResolveAsdInstancesParams } from './resolve-asd-instances.types'
export { resolveFsdInstances } from './resolve-fsd-instances'
export type { FsdInstances, ResolveFsdInstancesParams } from './resolve-fsd-instances.types'
export {
	isInScope,
	resolveTemplateScope,
	scopeOfInstance,
	scopeWithin,
} from './resolve-template-scope'
export type { ScopeCache, SsdTemplateScope, TemplateScope } from './template-scope.types'
export { scopeOfOwned, ssdScopeOf } from './ssd-template-scope'
export { WHOLE_SSD_SCOPE } from './template-scope.constants'
