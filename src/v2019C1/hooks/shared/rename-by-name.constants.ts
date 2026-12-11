import { isElementOf } from '@dialecte/core/helpers'
import { validateValue } from '@dialecte/core/utils'

import { SCL_DIALECTE_CONFIG } from '@/v2019C1/config/dialecte.config'
import { IED_TAG } from '@/v2019C1/constants/element-tags.constants'
import { SPECIFIED_IED_NAME_ATTRIBUTE } from '@/v2019C1/constants/lnode-spec-naming'
import { RELATIVE_IED_NAME } from '@/v2019C1/constants/naming'
import { TUPLE_REFERENCE_PAIRS } from '@/v2019C1/constants/reference-pairs'
import { DEFINITION } from '@/v2019C1/definition'
import { getIdentityFields } from '@/v2019C1/extensions/lifecycle/constraints/identity-fields'
import { TUPLE_TARGET_TAGS_BY_KIND } from '@/v2019C1/extensions/reference/query/ied-tuple/ied-tuple.constants'
import { tupleTargetKind } from '@/v2019C1/extensions/reference/query/ied-tuple/tuple-target-kind'

import type {
	ByNameReferrer,
	NamedPart,
	NamingKind,
	NamingKindDescriptor,
	NamingPrefix,
	NamingScope,
	NotFollowedReferrerTag,
	RenamedTag,
} from './rename-by-name.types'
import type { Scl } from '@/v2019C1/config'
import type { IedRole, TupleReferencePair } from '@/v2019C1/constants/reference-pairs.types'
import type * as Core from '@dialecte/core'

/**
 * The four naming kinds a rename follows by names alone: what each names, the IED roles of the referrers that follow it
 * (the IED kind writes an IED name, so only the referrers carrying one; the address kinds the addresses whose names are
 * the whole reference) and the other parts of the chain a referrer must name.
 */
const NAMING_KINDS = [
	{
		kind: 'ied',
		part: 'ied',
		renamed: 'ied',
		iedRoles: ['attribute', 'text'],
		context: [],
		sharedReason: 'ied-name-shared',
	},
	{
		kind: 'accessPoint',
		part: 'accessPoint',
		renamed: 'ap',
		iedRoles: ['attribute', 'text', 'ancestor'],
		context: ['ied'],
		sharedReason: 'access-point-name-shared',
	},
	{
		kind: 'controlBlock',
		part: 'controlBlock',
		renamed: 'cb',
		iedRoles: ['parentAttribute'],
		context: ['ied', 'lDevice'],
		sharedReason: 'control-block-name-shared',
	},
	{
		kind: 'logicalDevice',
		part: 'lDevice',
		renamed: 'ld',
		iedRoles: ['parentAttribute'],
		context: ['ied', 'controlBlock'],
		sharedReason: 'logical-device-inst-shared',
	},
] as const satisfies readonly NamingKindDescriptor[]

/** The tuple registry read as plain pairs by tag (one widening, no per-entry cast). */
const PAIRS_BY_TAG: Readonly<Record<string, readonly TupleReferencePair[] | undefined>> =
	TUPLE_REFERENCE_PAIRS

/** The definition read through its public shape: per tag, its attributes and its identity constraints. */
const ELEMENT_DEFINITIONS: Readonly<
	Record<string, Pick<Core.ElementDefinition, 'attributes' | 'constraints'> | undefined>
> = DEFINITION

/** The specified naming of an LNode names its specification IED (`sIedName`): it follows that IED's rename, written in place. */
const SPECIFIED_NAMING_REFERRER: ByNameReferrer = {
	tagName: 'LNodeSpecNaming',
	carrier: { attribute: SPECIFIED_IED_NAME_ATTRIBUTE },
	iedRole: { attribute: SPECIFIED_IED_NAME_ATTRIBUTE },
	relative: false,
	uuidPairs: [],
	contextAttributes: {},
	write: 'in-place',
	onlyFor: 'specification-ied',
}

/** The name each part of an address is read by, which a listed reason names. */
export const NAMING_PREFIXES: Readonly<Record<NamedPart, NamingPrefix>> = {
	ied: 'ied-name',
	accessPoint: 'access-point-name',
	lDevice: 'logical-device-inst',
	controlBlock: 'control-block-name',
}

/** The tags that may name each kind by names alone, in registry order, derived from the registry. */
export const BY_NAME_REFERRERS: ReadonlyMap<NamingKind, readonly ByNameReferrer[]> = new Map(
	NAMING_KINDS.map((kind) => [kind.kind, byNameReferrers({ kind })]),
)

/** Each renamed tag a referrer follows: its kind, its scope (from the definition's keys), its identity, its referrers. */
export const RENAMED_TAGS: ReadonlyMap<string, RenamedTag> = renamedTags()

/** The naming of an IED: the name another IED's references name it by, judged by every kind (the IED link). */
export const IED_NAMING: RenamedTag = namingOf({ tagName: IED_TAG })

/** The scope of each renamed tag (`IED`, `AccessPoint`, `LDevice`, `GSEControl`, `SampledValueControl`), from the definition. */
export const NAMING_SCOPES: ReadonlyMap<Scl.ElementsOf, NamingScope> = new Map(
	[...RENAMED_TAGS.values()].map(({ scope }) => [scope.selector.at(-1) ?? scope.holder, scope]),
)

/** The renamed tag given, which a constant needs: its absence throws at load. */
function namingOf(params: { tagName: string }): RenamedTag {
	const { tagName } = params
	const naming = RENAMED_TAGS.get(tagName)
	if (!naming) throw new Error(`no by-name referrer follows the rename of ${tagName}`)
	return naming
}

/**
 * The referrers of a kind, in registry order: a tag one pair of which carries the kind's part (any pair for the IED kind;
 * the access point also by `via`) with an IED role of the kind. The IED kind is led by the specified naming.
 */
function byNameReferrers(params: { kind: NamingKindDescriptor }): ByNameReferrer[] {
	const { kind } = params
	const derived = Object.entries(PAIRS_BY_TAG).flatMap(function referrerOf([
		tagName,
		pairs = [],
	]): ByNameReferrer[] {
		const [carrying] = pairs.filter((pair) => partAttributeOf({ pair, part: kind.part }) !== null)
		if (!carrying || !isByNameTag(tagName)) return []
		const iedRole = carrying.tuple.ied
		if (!kind.iedRoles.includes(roleName({ role: iedRole }))) return []
		return [
			{
				tagName,
				carrier: carrierOf({ pair: carrying, part: kind.part }),
				iedRole,
				relative: admitsRelativeIedName({ tagName, role: iedRole }),
				uuidPairs: uuidPairsOf({ pairs, part: kind.part }),
				contextAttributes: Object.fromEntries(
					kind.context.flatMap((part) => {
						if (part === 'ied') return []
						const attribute = carrying.tuple[part]
						return attribute ? [[part, attribute]] : []
					}),
				),
				write: 'tuple',
			},
		]
	})
	return kind.kind === 'ied' ? [SPECIFIED_NAMING_REFERRER, ...derived] : derived
}

/**
 * Each tag renamed by a kind with a referrer reached by its rename: a pair carrying the part names another kind of
 * target (the address of a control block names its logical device), or names that tag (the address of a GOOSE control
 * block, not of a sampled value one).
 */
function renamedTags(): Map<string, RenamedTag> {
	const renamed = new Map<string, RenamedTag>()
	for (const kind of NAMING_KINDS) {
		const tags =
			kind.renamed === 'ied' ? [IED_TAG] : (TUPLE_TARGET_TAGS_BY_KIND.get(kind.renamed) ?? [])
		for (const tagName of tags) {
			const referrers = (BY_NAME_REFERRERS.get(kind.kind) ?? []).filter((referrer) =>
				reaches({ referrer, kind, tagName }),
			)
			if (referrers.length === 0) continue
			const [attribute] = getIdentityFields(tagName)
			if (!attribute) throw new Error(`the renamed tag ${tagName} has no identity field`)
			renamed.set(tagName, {
				kind,
				scope: namingScopeOf({ tagName, attribute }),
				attribute,
				referrers,
			})
		}
	}
	return renamed
}

/** Whether a rename of `tagName` reaches a referrer of the kind. */
function reaches(params: {
	referrer: ByNameReferrer
	kind: NamingKindDescriptor
	tagName: string
}): boolean {
	const { referrer, kind, tagName } = params
	if (referrer.onlyFor === 'specification-ied') return tagName === IED_TAG
	const pairs = PAIRS_BY_TAG[referrer.tagName] ?? []
	return pairs.some(
		(pair) =>
			partAttributeOf({ pair, part: kind.part }) !== null &&
			(tupleTargetKind(pair.tuple) !== kind.renamed || pair.target.includes(tagName)),
	)
}

/**
 * The scope of a renamed tag: the key or unique constraint of the definition whose selector ends at the tag and whose one
 * field reads its identity attribute, by the element declaring it and its selector. A tag with none throws: nothing would
 * say which other element can hold its name.
 */
function namingScopeOf(params: { tagName: string; attribute: string }): NamingScope {
	const { tagName, attribute } = params
	for (const [holder, definition] of Object.entries(ELEMENT_DEFINITIONS)) {
		for (const constraint of definition?.constraints ?? []) {
			if (constraint.kind === 'keyref' || !readsOneAttribute({ constraint, attribute })) continue
			for (const path of constraint.selector) {
				const selector = path.steps.flatMap(({ name }) =>
					name !== undefined && isElementOf(name, SCL_DIALECTE_CONFIG) ? [name] : [],
				)
				if (
					!path.deep &&
					selector.length === path.steps.length &&
					selector.at(-1) === tagName &&
					isElementOf(holder, SCL_DIALECTE_CONFIG)
				) {
					return { holder, selector }
				}
			}
		}
	}
	throw new Error(
		`no key or unique constraint of the definition names the ${attribute} of ${tagName}`,
	)
}

/** Whether a constraint compares one field, the attribute given of the selected element itself. */
function readsOneAttribute(params: {
	constraint: Core.IdentityConstraint
	attribute: string
}): boolean {
	const { constraint, attribute } = params
	const [field, ...others] = constraint.fields
	return (
		others.length === 0 &&
		field !== undefined &&
		field.every((path) => path.steps.length === 0 && path.attribute?.name === attribute)
	)
}

/** Whether a registry tag can name a renamed part by names alone (see `NotFollowedReferrerTag`). */
function isByNameTag(tagName: string): tagName is NotFollowedReferrerTag {
	return (PAIRS_BY_TAG[tagName] ?? []).some(
		(pair) => !('ancestor' in pair.tuple.ied) || pair.tuple.accessPoint !== undefined,
	)
}

/** The attribute of a pair naming the part (the access point also by `via`); `null` when it names none, '' for the IED. */
function partAttributeOf(params: { pair: TupleReferencePair; part: NamedPart }): string | null {
	const { pair, part } = params
	if (part === 'ied') return ''
	const attribute = pair.tuple[part] ?? (part === 'accessPoint' ? pair.via?.accessPoint : undefined)
	return attribute ?? null
}

/** The pairs whose `tuple` carries the part, whose uuid names the renamed element or one below it: all for the IED. */
function uuidPairsOf(params: {
	pairs: readonly TupleReferencePair[]
	part: NamedPart
}): readonly TupleReferencePair[] {
	const { pairs, part } = params
	return part === 'ied' ? pairs : pairs.filter((pair) => pair.tuple[part] !== undefined)
}

/** What holds the part a referrer names: its IED attribute or text for the IED kind, the attribute of the part else. */
function carrierOf(params: {
	pair: TupleReferencePair
	part: NamedPart
}): ByNameReferrer['carrier'] {
	const { pair, part } = params
	if (part !== 'ied') return { attribute: partAttributeOf({ pair, part }) ?? '' }
	const { ied } = pair.tuple
	return 'attribute' in ied ? { attribute: ied.attribute } : { text: true }
}

/** The name of an IED role: where the referrer reads its IED. */
function roleName(params: {
	role: IedRole
}): 'attribute' | 'text' | 'ancestor' | 'parentAttribute' {
	const { role } = params
	if ('attribute' in role) return 'attribute'
	if ('text' in role) return 'text'
	if ('ancestor' in role) return 'ancestor'
	return 'parentAttribute'
}

/** Whether the definition's type of the referrer's IED attribute admits the relative IED name (`tIEDNameOrRelative`). */
function admitsRelativeIedName(params: { tagName: string; role: IedRole }): boolean {
	const { tagName, role } = params
	if (!('attribute' in role)) return false
	const type = ELEMENT_DEFINITIONS[tagName]?.attributes.details[role.attribute]?.type
	return type !== undefined && validateValue({ value: RELATIVE_IED_NAME, type }) === undefined
}
