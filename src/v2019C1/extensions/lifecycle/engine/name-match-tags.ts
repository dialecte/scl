import { TEMPLATE_INSTANCE_ROOT_TAGS } from '@/v2019C1/constants/element-tags.constants'
import { PARENTS } from '@/v2019C1/definition/constants.generated'
import { DEFINITION } from '@/v2019C1/definition/definition.generated'
import { isTopologyLevel } from '@/v2019C1/helpers'

let cached: ReadonlySet<string> | undefined

/**
 * The tags a newer template's added element may be paired with the project's own element of the same name: the tags of an
 * application, function or substation instance whose name identifies them (their name alone, or a required name and no
 * identity field), that carry a template lineage, below such an instance, and are no topology level (a level pairs by its
 * own mapping). Derived from the definition, read once.
 */
export function readNameMatchTags(): ReadonlySet<string> {
	cached ??= deriveNameMatchTags()
	return cached
}

function deriveNameMatchTags(): ReadonlySet<string> {
	const reachable = readTagsBelowAnInstance()
	const tags = new Set<string>()
	for (const [tagName, definition] of Object.entries(DEFINITION)) {
		if (!reachable.has(tagName) || isTopologyLevel(tagName)) continue
		const { details, identityFields = [] } = definition.attributes as {
			details: Record<string, { required?: boolean } | undefined>
			identityFields?: readonly string[]
		}
		if (!details.templateUuid) continue
		const byName = identityFields.length === 1 && identityFields[0] === 'name'
		const requiredNameOnly = identityFields.length === 0 && details.name?.required === true
		if (byName || requiredNameOnly) tags.add(tagName)
	}
	return tags
}

/** Every tag the schema lets sit below an application, a function or a substation, at any depth. */
function readTagsBelowAnInstance(): ReadonlySet<string> {
	const children = new Map<string, string[]>()
	for (const [tagName, parents] of Object.entries(PARENTS)) {
		for (const parent of parents) children.set(parent, [...(children.get(parent) ?? []), tagName])
	}
	const reached = new Set<string>()
	const pending: string[] = [...TEMPLATE_INSTANCE_ROOT_TAGS]
	for (let tagName = pending.pop(); tagName; tagName = pending.pop()) {
		for (const child of children.get(tagName) ?? []) {
			if (reached.has(child)) continue
			reached.add(child)
			pending.push(child)
		}
	}
	return reached
}
