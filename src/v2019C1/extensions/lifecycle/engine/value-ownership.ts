import {
	classifyText,
	isDataInstance,
	readIedCapabilities,
	readOwnershipPolicy,
} from './change-ownership'
import { NO_CAPABILITIES } from './change-ownership.constants'
import { DEFAULT_NOT_PERMITTED } from './diff-policy.constants'
import { readLostDataInstances } from './lost-data-instances'
import { editDecisionOf, readNotPermitted, resolveEditDecisions } from './not-permitted'
import { isLowerRevision } from './project-owned-attributes'
import { readRevisionRaises } from './revision-raises'
import { readSupervisionAdmission } from './supervision-admission'
import { textChangeOf } from './text-change'
import { readThreeWay, threeWayDecisionOf } from './three-way'
import { NO_THREE_WAY } from './three-way.constants'
import { sameTypeAcross } from './type-change'
import {
	DECIDABLE_REASONS,
	ENUMERATED_BASIC_TYPE,
	SETTABLE_VALUE_KIND,
} from './value-ownership.constants'

import { throwDialecteError } from '@dialecte/core'

import { SCL_ERRORS } from '@/v2019C1/errors'
import { LNODE_TYPE_ATTRIBUTE } from '@/v2019C1/extensions/data-model/query/data-types.constants'
import { readValueTypes } from '@/v2019C1/extensions/data-model/query/read-value-types'
import { VALUE_TAGS } from '@/v2019C1/extensions/data-model/query/read-value-types.constants'
import { readAttribute, readValueImport } from '@/v2019C1/helpers'

import type { BasePairing } from './base-pairing.types'
import type { OwnershipPolicy } from './change-ownership.types'
import type { DiffNode, ReportInstance, TextChange } from './diff.types'
import type { NotPermittedEdit, NotPermittedEdits } from './not-permitted.types'
import type { ThreeWayItem } from './three-way.types'
import type {
	HeldDefinition,
	HeldValue,
	SettableValue,
	TakenOver,
	TextComparison,
	TypeContext,
	AssertKeepsOfferedParams,
	OwnershipInputs,
	ReadEditViewsParams,
	EditViews,
	ReadOwnershipInputsParams,
	ReadValueOwnershipParams,
	ValueOwnership,
} from './value-ownership.types'
import type { SettableValues } from './value-ownership.types'
import type { Config } from '@/v2019C1/config'
import type {
	TypeMember,
	ValueTypes,
} from '@/v2019C1/extensions/data-model/query/read-value-types.types'
import type {
	Keeps,
	NotPermittedRule,
	TakeOvers,
} from '@/v2019C1/extensions/lifecycle/contract.types'
import type { NamesFollow } from '@/v2019C1/extensions/lifecycle/scenario-policy.types'
import type * as Core from '@dialecte/core'
import type { AnyTreeRecord } from '@dialecte/core'

/**
 * What the project keeps of a template's values, and what of its data the template's types no longer name, for one
 * report or apply (the diff and the reconcile read it alike, so the report lists what the apply writes): the values the
 * project may set (see `settableValuesUnder`), the take-overs the consumer names, and the data instances the type of
 * their logical node no longer holds (`readLostDataInstances`). The template's types are read once, only when either
 * tree holds data.
 */
export async function readValueOwnership(
	query: Core.Query<Config>,
	params: ReadValueOwnershipParams,
): Promise<ValueOwnership> {
	return readOwnedValues(query, params)
}

/**
 * The project's edits against the version the IED was placed from, from what the ownership of the values is read from:
 * the device's parts it edited (`readNotPermitted`) and the settable values compared three ways (`readThreeWay`), the
 * consumer's decisions resolved once for both.
 */
function editViewsOf(params: {
	basePairing?: BasePairing
	policy: OwnershipPolicy
	settableValues: SettableValues
	projectNamesLogicalDevices: boolean
	namesFollow: NamesFollow
	notPermitted?: NotPermittedRule | undefined
	keep?: Keeps | undefined
	takeOver: TakeOvers | undefined
	instanceTree: AnyTreeRecord
}): EditViews {
	const { basePairing, policy, settableValues } = params
	const decisions = resolveEditDecisions({
		instanceTree: params.instanceTree,
		takeOver: params.takeOver,
		keep: params.keep,
	})
	return {
		notPermitted: readNotPermitted({
			basePairing,
			policy,
			settableValues,
			rule: params.notPermitted ?? DEFAULT_NOT_PERMITTED,
			namesFollow: params.namesFollow,
			projectNamesLogicalDevices: params.projectNamesLogicalDevices,
			takeOver: params.takeOver,
			keep: params.keep,
			instanceTree: params.instanceTree,
		}),
		threeWay: basePairing
			? readThreeWay({
					basePairing,
					policy,
					settableValues,
					decisions,
					namesFollow: params.namesFollow,
					projectNamesLogicalDevices: params.projectNamesLogicalDevices,
				})
			: { ...NO_THREE_WAY, decisions },
	}
}

/**
 * What the ownership of an update's values is read from, once the update reads it: the device file's capabilities and
 * policy, and the values it holds with those the project may set. A fork follows the other version's values and names:
 * none is the project's to keep.
 */
async function readOwnershipInputs(
	query: Core.Query<Config>,
	params: ReadOwnershipInputsParams,
): Promise<OwnershipInputs> {
	const { sourceTree, instanceTree } = params
	const keepsValues = params.namesFollow === 'project'
	const capabilities = keepsValues ? readIedCapabilities({ sourceTree }) : NO_CAPABILITIES
	const policy = readOwnershipPolicy({
		sourceTree,
		capabilities,
		keepsSupervision: keepsValues && params.keepsSupervision === true,
	})
	const projectNamesLogicalDevices = keepsValues && capabilities.namesLogicalDevices
	if (!holdsValue(sourceTree) && !holdsDataInstance(instanceTree)) {
		return {
			capabilities,
			policy,
			projectNamesLogicalDevices,
			settableValues: new Map(),
			held: [],
			types: undefined,
		}
	}
	const types = params.valueTypes ?? (await readValueTypes(query))
	const held = keepsValues ? heldValuesUnder({ node: sourceTree, context: undefined, types }) : []
	const settableValues = new Map([
		...held.flatMap(([id, value]): [string, SettableValue][] =>
			value.settable ? [[id, value.settable]] : [],
		),
		// the project's supervision references: its own whatever their definition says
		...[...policy.supervisionValues].map((id): [string, SettableValue] => [id, {}]),
	])
	return { capabilities, policy, projectNamesLogicalDevices, settableValues, held, types }
}

/**
 * The project's edits against the version the IED was placed from, read once at the entry of an IED's update, before
 * anything is written: the update refuses what waits for a decision there (`update.ied`), and the diff and the reconcile
 * read the same from the same inputs.
 */
export async function readEditViews(
	query: Core.Query<Config>,
	params: ReadEditViewsParams,
): Promise<EditViews> {
	const inputs = await readOwnershipInputs(query, {
		...params,
		valueTypes: params.basePairing?.valueTypes.theirs,
	})
	return editViewsOf({ ...params, ...inputs })
}

async function readOwnedValues(
	query: Core.Query<Config>,
	params: ReadValueOwnershipParams,
): Promise<ValueOwnership> {
	const { sourceTree, instanceTree, matchKey } = params
	const takeOver = resolveTakeOvers({ takeOver: params.takeOver, tree: instanceTree })
	const { capabilities, policy, projectNamesLogicalDevices, settableValues, held, types } =
		await readOwnershipInputs(query, {
			...params,
			valueTypes: params.basePairing?.valueTypes.theirs,
		})
	const keepsValues = params.namesFollow === 'project'
	const views =
		params.editViews ??
		editViewsOf({ ...params, policy, settableValues, projectNamesLogicalDevices })
	const supervision = await readSupervisionAdmission({
		sourceTree,
		instanceTree,
		matches: params.matches,
		matchKey,
		capabilities,
		reads: keepsValues,
		keepsSupervision: policy.keepsSupervision,
		sameType: ({ sourceId, instanceId }) =>
			sameTypeAcross(query, {
				targetQuery: params.targetQuery,
				tagName: 'LNodeType',
				sourceId,
				instanceId,
				comparison: params.typeComparison,
			}),
	})
	if (!types) {
		return {
			settableValues,
			revisionRaises: new Map(),
			policy,
			lostData: new Set(),
			takeOver,
			projectNamesLogicalDevices,
			supervision,
			...views,
		}
	}
	return {
		projectNamesLogicalDevices,
		policy,
		settableValues,
		revisionRaises: readRevisionRaises({
			sourceTree,
			instanceTree,
			matches: params.matches,
			constraints: new Map(
				held.flatMap(([id, value]): [string, string][] => (value.fc ? [[id, value.fc]] : [])),
			),
			settableValues,
			takeOver,
			threeWay: views.threeWay,
		}),
		lostData: readLostDataInstances({ sourceTree, instanceTree, matchKey, types }),
		takeOver,
		supervision,
		...views,
	}
}

/**
 * Compare a matched element's text as the report lists it and the apply writes it: a value the project may set keeps
 * the project's text (`keptTextChange`) unless the consumer takes the template's over (`takenOver`); a kept text its
 * enumeration no longer allows waits for a decision (`requiresDecision`); any other text the template changed is a
 * change (`textChange`).
 */
export function compareText(params: {
	sourceNode: AnyTreeRecord
	instanceNode: AnyTreeRecord
	ownership: ValueOwnership
}): TextComparison {
	const revision = params.ownership.revisionRaises.get(params.sourceNode.id)
	if (revision?.kind !== 'refused') return comparedText(params)
	// a revision the update cannot raise stays the project's, whatever the file says: its text is kept, the report says
	// it is not raised
	const textChange = textChangeOf(params)
	return {
		...(textChange
			? { keptTextChange: { ...textChange, reason: 'revision-not-raised' as const } }
			: {}),
		revisionNotRaised: {
			revision: revision.revision,
			refusal: revision.refusal,
			value: revision.value,
		},
	}
}

function comparedText(params: {
	sourceNode: AnyTreeRecord
	instanceNode: AnyTreeRecord
	ownership: ValueOwnership
}): TextComparison {
	const { sourceNode, instanceNode, ownership } = params
	const textChange = textChangeOf({ sourceNode, instanceNode })
	const revision = ownership.revisionRaises.get(sourceNode.id)
	// a name plate revision of a logical node whose parameters the update changes: the project's value raised, not the file's
	if (revision?.kind === 'raise')
		return { textChange: { before: instanceNode.value.trim(), after: revision.to } }
	if (!textChange) return {}
	// the parameters the revision counts stay the project's: so does the revision
	if (revision?.kind === 'keep')
		return { keptTextChange: { ...textChange, reason: 'parameters-unchanged' } }
	// a name plate revision counts what changed: the newer version's, lower than the project's, is not written
	if (
		classifyText({ valId: sourceNode.id, policy: ownership.policy }).reason ===
			'revision-only-rises' &&
		isLowerRevision({ template: textChange.after, project: textChange.before })
	)
		return { keptTextChange: { ...textChange, reason: 'revision-only-rises' } }
	const threeWay = ownership.threeWay.values.get(sourceNode.id)
	if (threeWay)
		return threeWayText({ textChange, item: threeWay, ownership, instanceId: instanceNode.id })
	const edit = ownership.notPermitted.values.get(instanceNode.id)
	if (edit)
		return notPermittedText({
			textChange,
			edit,
			edits: ownership.notPermitted,
			instanceId: instanceNode.id,
		})
	const settable = ownership.settableValues.get(sourceNode.id)
	if (!settable) return { textChange }
	if (ownership.takeOver.all || ownership.takeOver.ids.has(instanceNode.id))
		return { textChange, takenOver: true }
	if (settable.allowed && !settable.allowed.has(textChange.before))
		return { textChange, requiresDecision: 'value-outside-enumeration' }
	return {
		keptTextChange: {
			...textChange,
			reason: ownership.policy.supervisionValues.has(sourceNode.id)
				? 'supervision'
				: 'settable-value',
		},
	}
}

/**
 * A settable text, given the version the IED was placed from: the newer version's is written when only it changed the
 * text, the project's stays when only the project did (listed `project-change`), and a text both changed differently is
 * a conflict, kept and undecided until the consumer takes the newer version over or keeps the project's.
 */
export function threeWayText(params: {
	textChange: TextChange
	item: ThreeWayItem
	ownership: ValueOwnership
	instanceId: string
}): TextComparison {
	const { textChange, item, ownership, instanceId } = params
	const change = {
		...textChange,
		...(item.after === undefined ? {} : { after: item.after }),
		base: item.base,
	}
	const decision = threeWayDecisionOf({ view: ownership.threeWay, instanceId })
	// the two texts name the same, one as written and the other in the project's names
	if (item.outcome === 'none') return {}
	if (item.outcome === 'theirs') return { textChange: change }
	if (decision === 'take') return { textChange: change, takenOver: true }
	if (item.outcome === 'mine') return { keptTextChange: { ...change, reason: 'project-change' } }
	return {
		keptTextChange: {
			...change,
			reason: 'changed-on-both-sides',
			...(decision === undefined ? { undecided: true as const } : {}),
		},
	}
}

/**
 * A text the project edited of a part only the device's tool may change: the device file's is written and said not
 * permitted (`notPermitted: 'apply'`, or taken over), or the project's kept (`'decide'`), waiting for a decision unless
 * the consumer kept it.
 */
function notPermittedText(params: {
	textChange: TextChange
	edit: NotPermittedEdit
	edits: NotPermittedEdits
	instanceId: string
}): TextComparison {
	const { textChange, edit, edits, instanceId } = params
	const base = edit.base === undefined ? {} : { base: edit.base }
	const decision = editDecisionOf({ edits, instanceId })
	if (edits.rule === 'apply' || decision === 'take')
		return {
			textChange: { ...textChange, ...base, notPermitted: true },
			...(decision === 'take' ? { takenOver: true as const } : {}),
		}
	return {
		keptTextChange: {
			...textChange,
			...base,
			reason: 'not-permitted',
			...(decision === undefined ? { undecided: true as const } : {}),
		},
	}
}

/**
 * The values a consumer takes over in a subtree of the project: every one for `'all'`, else every element of the
 * subtrees the take-overs name (a `Val`, or an element holding values, an IED: all of them below it), by id.
 */
export function resolveTakeOvers(params: {
	takeOver: TakeOvers | undefined
	tree: AnyTreeRecord
}): TakenOver {
	const { takeOver, tree } = params
	if (takeOver === 'all') return { all: true, ids: new Set() }
	const named = new Set((takeOver ?? []).map((entry) => elementKey(entry.element)))
	return { all: false, ids: new Set(takenOverUnder({ node: tree, named, within: false })) }
}

/** The ids of the elements of a subtree inside one a take-over names (the named elements included). */
function takenOverUnder(params: {
	node: AnyTreeRecord
	named: ReadonlySet<string>
	within: boolean
}): string[] {
	const { node, named } = params
	const within = params.within || named.has(elementKey(node))
	const own = within ? [node.id] : []
	return [...own, ...node.tree.flatMap((child) => takenOverUnder({ node: child, named, within }))]
}

/** An element as `<tag>:<id>`: how a take-over and the report name it. */
function elementKey(element: { tagName: string; id?: string }): string {
	return `${element.tagName}:${element.id ?? ''}`
}

/**
 * Refuse a take-over the report does not list as taken: one naming an element that keeps no value the project may set
 * (`TAKE_OVER_NOT_OFFERED`, the first one).
 */
export function assertTakeOversOffered(params: {
	instances: readonly ReportInstance[]
	takeOver: TakeOvers | undefined
}): void {
	const { instances, takeOver } = params
	if (!takeOver || takeOver === 'all' || takeOver.length === 0) return
	const taken = new Set(
		instances.flatMap((instance) => takenOverKeys({ node: instance.tree, above: [] })),
	)
	const refused = takeOver.find(
		(entry) => !entry.element.id || !taken.has(elementKey(entry.element)),
	)
	if (!refused) return
	throwDialecteError(SCL_ERRORS.TAKE_OVER_NOT_OFFERED, {
		meta: { element: { tagName: refused.element.tagName, id: refused.element.id } },
		detail: `a take-over names ${refused.element.tagName} "${String(refused.element.id)}", which keeps no value the project may set`,
	})
}

/**
 * The project elements, as `<tag>:<id>`, a take-over may name in a tree: each node the report lists as taken over, and
 * every element above it.
 */
function takenOverKeys(params: { node: DiffNode; above: readonly string[] }): string[] {
	const { node, above } = params
	const ref = node.instanceRef
	const path = ref ? [...above, elementKey(ref)] : above
	const own = node.takenOver || holdsDecidableKept(node) ? path : []
	return [...own, ...node.children.flatMap((child) => takenOverKeys({ node: child, above: path }))]
}

/** Whether a node lists an edit of the project it keeps as not permitted, or a conflict: taking over or keeping it is offered. */
function holdsDecidableKept(node: DiffNode): boolean {
	return (
		(node.keptTextChange !== undefined && DECIDABLE_REASONS.has(node.keptTextChange.reason)) ||
		Boolean(node.keptAttributeChanges?.some((change) => DECIDABLE_REASONS.has(change.reason)))
	)
}

/**
 * Refuse a keep the report does not list as holding a not-permitted edit: one naming an element with none at or below it
 * (`KEEP_NOT_OFFERED`, the first one).
 */
export function assertKeepsOffered(params: AssertKeepsOfferedParams): void {
	const { instances, keep } = params
	if (!keep || keep === 'all' || keep.length === 0) return
	const offered = new Set(
		instances.flatMap((instance) => decidableKeptKeys({ node: instance.tree, above: [] })),
	)
	const refused = keep.find((entry) => !entry.element.id || !offered.has(elementKey(entry.element)))
	if (!refused) return
	throwDialecteError(SCL_ERRORS.KEEP_NOT_OFFERED, {
		meta: { element: { tagName: refused.element.tagName, id: refused.element.id } },
		detail: `a keep names ${refused.element.tagName} "${String(refused.element.id)}", which holds no not-permitted edit and no conflict`,
	})
}

/** The project elements, as `<tag>:<id>`, a keep may name: each node listing a not-permitted edit, and every element above it. */
function decidableKeptKeys(params: { node: DiffNode; above: readonly string[] }): string[] {
	const { node, above } = params
	const ref = node.instanceRef
	const path = ref ? [...above, elementKey(ref)] : above
	const own = holdsDecidableKept(node) ? path : []
	return [
		...own,
		...node.children.flatMap((child) => decidableKeptKeys({ node: child, above: path })),
	]
}

/** Whether a subtree holds a data instance. */
function holdsDataInstance(node: AnyTreeRecord): boolean {
	return node.tagName === VALUE_TAGS.object || node.tree.some(holdsDataInstance)
}

/** Whether a subtree holds a value. */
function holdsValue(node: AnyTreeRecord): boolean {
	return node.tagName === VALUE_TAGS.value || node.tree.some(holdsValue)
}

/**
 * The values below a node with their functional constraint and, when the project may set them, what they allow,
 * walking the data down the types: a logical node opens its type, a `DOI` / `SDI` the member it names, a `DAI` the data
 * attribute its values are given for. The constraint is the data attribute's, carried down a structure to the values of
 * its members (a member has none).
 */
function heldValuesUnder(params: {
	node: AnyTreeRecord
	context: TypeContext | undefined
	types: ValueTypes
	definition?: HeldDefinition
	constraint?: string
}): [string, HeldValue][] {
	const { node, types } = params
	if (node.tagName === VALUE_TAGS.value) {
		const settable = params.definition && settableValueOf({ definition: params.definition, types })
		return settable || params.definition?.fc
			? [
					[
						node.id,
						{
							...(params.definition?.fc ? { fc: params.definition.fc } : {}),
							...(settable ? { settable } : {}),
						},
					],
				]
			: []
	}
	const lnType = readAttribute({ record: node, name: LNODE_TYPE_ATTRIBUTE, defaults: 'none' })
	const context: TypeContext | undefined = lnType
		? { kind: 'logical-node', id: lnType }
		: params.context && childContextOf({ node, context: params.context, types })
	const member =
		params.context && !lnType && isDataInstance(node)
			? memberNamed({ node, context: params.context, types })
			: undefined
	const constraint = member?.fc ?? params.constraint
	const definition =
		node.tagName === VALUE_TAGS.attribute
			? {
					...valueDefinitionOf({ node, context: params.context, types }),
					...(constraint ? { fc: constraint } : {}),
				}
			: params.definition
	return node.tree.flatMap((child) =>
		heldValuesUnder({ node: child, context, types, definition, constraint }),
	)
}

/** Where a `DOI` or an `SDI` leads in the types: the type of the member it names. */
export function childContextOf(params: {
	node: AnyTreeRecord
	context: TypeContext
	types: ValueTypes
}): TypeContext | undefined {
	const { node, context, types } = params
	if (node.tagName !== VALUE_TAGS.object && node.tagName !== VALUE_TAGS.subInstance)
		return undefined
	const member = memberNamed({ node, context, types })
	if (!member?.type) return undefined
	return { kind: member.continuesObject ? 'object' : 'attribute', id: member.type }
}

/**
 * What a `DAI`'s values are held to: its own kind, else its data attribute's, and whether its value is imported
 * (`readValueImport`) — only its own when its data attribute is not found in the template's types.
 */
function valueDefinitionOf(params: {
	node: AnyTreeRecord
	context: TypeContext | undefined
	types: ValueTypes
}): HeldDefinition {
	const { node, context, types } = params
	const member = context ? memberNamed({ node, context, types }) : undefined
	const valKind = readAttribute({ record: node, name: 'valKind', defaults: 'none' })
	return {
		...member?.definition,
		...(valKind ? { valKind } : {}),
		imported: readValueImport({ instance: node, dataAttribute: member?.record }),
	}
}

/** The member of the current type a `DOI`, `SDI` or `DAI` names. */
export function memberNamed(params: {
	node: AnyTreeRecord
	context: TypeContext
	types: ValueTypes
}): TypeMember | undefined {
	const { node, context, types } = params
	const name = readAttribute({ record: node, name: 'name', defaults: 'none' })
	return name ? types.membersById.get(context.id)?.get(name) : undefined
}

/** A value the project may set, with the values its enumeration allows; none when it may not set it. */
function settableValueOf(params: {
	definition: HeldDefinition
	types: ValueTypes
}): SettableValue | undefined {
	const { definition, types } = params
	const settable = definition.valKind === SETTABLE_VALUE_KIND || definition.imported === true
	if (!settable) return undefined
	const allowed =
		definition.bType === ENUMERATED_BASIC_TYPE && definition.type
			? types.enumerationsById.get(definition.type)
			: undefined
	return allowed ? { allowed } : {}
}
