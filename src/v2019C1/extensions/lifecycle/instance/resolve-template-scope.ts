import { PLACED_FUNCTION_TAGS } from '../layers/function/placed-function-tag.constants'
import { refuse } from '../refusal'
import { NO_INSTANCE, NOT_AN_INSTANCE, SCOPE_CONTAINER_TAGS } from './template-scope.constants'

import { readAttribute } from '@/v2019C1/helpers'

import type { InstanceReader } from './instance.types'
import type {
	IsInScopeParams,
	ResolveTemplateScopeAnswer,
	ResolveTemplateScopeParams,
	ReadParentParams,
	ScopeOfInstanceParams,
	IsInstanceOfParams,
	ScopeRecord,
	ScopeRoot,
	ScopeWithinParams,
	TemplateScope,
} from './template-scope.types'
import type { Scl } from '@/v2019C1/config'

/**
 * The scope a template update or report reaches, from the element the consumer started it from. A target whose tag the
 * verb does not admit is refused (`not-an-instance`) whatever the scenario; a target that holds no instance comes back
 * as a miss, for the verb's entry to refuse when the scenario says so.
 */
export async function resolveTemplateScope(
	reader: InstanceReader,
	params: ResolveTemplateScopeParams,
): Promise<ResolveTemplateScopeAnswer> {
	const { verb, ref, targetInstance, policy, sourceUuid, operation } = params
	if (!policy.matchesInstances || !targetInstance) return { kind: 'whole' }

	if (SCOPE_CONTAINER_TAGS.has(targetInstance.tagName)) {
		// a container naming no element holds no instance; the entry refuses it, naming its operation
		if (!targetInstance.id) return NO_INSTANCE
		return scopeWithin({
			roots: [{ tagName: targetInstance.tagName, id: targetInstance.id } as ScopeRoot],
		})
	}

	const holdingTags: readonly string[] =
		verb === 'fsd' ? PLACED_FUNCTION_TAGS : verb === 'asd' && ref ? [ref.tagName] : []
	if (!holdingTags.includes(targetInstance.tagName)) {
		return refuse({
			code: 'TARGET_INSTANCE_REQUIRED',
			reason: 'not-an-instance',
			meta: { verb, named: targetInstance, reason: 'not-an-instance' },
			detail: `${operation ?? `a ${verb} update`} cannot start from a ${targetInstance.tagName}`,
		})
	}

	// an application is its own instance; a function climbs to the nearest one, never past a tag that holds none
	let record = await reader.any.getRecord(targetInstance)
	while (record) {
		if (!holdingTags.includes(record.tagName)) return NOT_AN_INSTANCE
		if (isInstanceOf({ record, matchKey: policy.matchKey, sourceUuid }))
			return scopeOfInstance({ record })
		if (verb === 'asd' || !record.parent) return NOT_AN_INSTANCE
		// dialecte-allow query-in-loop: the climb reads one parent per step, the nearest instance ends it
		record = await reader.any.getRecord(record.parent as Scl.Ref<Scl.ElementsOf>)
	}
	return NOT_AN_INSTANCE
}

/** The scope of the listed roots and what lies under them. */
export function scopeWithin(params: ScopeWithinParams): TemplateScope {
	return { kind: 'within', roots: params.roots }
}

/** The scope of one instance, with what it composes. */
export function scopeOfInstance(params: ScopeOfInstanceParams): TemplateScope {
	const { tagName, id } = params.record
	return { kind: 'instance', root: { tagName, id } as ScopeRoot, composes: 'all' }
}

/**
 * Whether a record lies in the scope: climbs `record.parent` one step at a time up to a root id or the document root,
 * each record visited remembered in the run's cache.
 */
export async function isInScope(reader: InstanceReader, params: IsInScopeParams): Promise<boolean> {
	const { scope, cache } = params
	if (scope.kind === 'whole') return true
	const rootIds = new Set(
		(scope.kind === 'within' ? scope.roots : [scope.root]).map(({ id }) => id),
	)
	const key = [...rootIds].sort().join(',')

	const visited: string[] = []
	let current: ScopeRecord | undefined = params.record
	let found = false
	while (current) {
		const known = cache.get(`${key}|${current.id}`)
		if (known !== undefined) {
			found = known
			break
		}
		visited.push(current.id)
		if (rootIds.has(current.id)) {
			found = true
			break
		}
		current = await readParent(reader, { record: current })
	}
	// dialecte-allow argument-mutation: the per-run memo is the cache's purpose, passed beside the scope
	for (const id of visited) cache.set(`${key}|${id}`, found)
	return found
}

/** Whether the record carries the source uuid under the scenario's match key. */
function isInstanceOf(params: IsInstanceOfParams): boolean {
	const { record, matchKey, sourceUuid } = params
	if (!sourceUuid) return false
	return readAttribute({ record, name: matchKey, defaults: 'none' }) === sourceUuid
}

/** The parent of a record, one read; none at the document root. */
async function readParent(
	reader: InstanceReader,
	params: ReadParentParams,
): Promise<ScopeRecord | undefined> {
	const { record } = params
	if (!record.parent) return undefined
	return reader.any.getRecord(record.parent as Scl.Ref<Scl.ElementsOf>)
}
