import { holdsKnownElement } from './private-wrapper-walk'

import { toRef } from '@dialecte/core/helpers'

import { deep } from '@/v2019C1/extensions/lifecycle/transplant/transaction'
import { readAttribute } from '@/v2019C1/helpers'
import {
	isOwnTransparentElement,
	isTransparentElement,
} from '@/v2019C1/helpers/transparent-elements'

import type { DiffNode } from './diff.types'
import type {
	AddWrapperParams,
	AttributeChangesParams,
	BaseWrappersOfParams,
	ComparedWrapper,
	ContentSignatureParams,
	CopyElementsParams,
	CountOfTypeParams,
	DiffPrivateWrappersParams,
	ElementSignatureParams,
	FingerprintOfParams,
	OwnerTypesParams,
	PairByTypeParams,
	PairWrappersParams,
	ReadWrappersParams,
	ReconcilePrivateWrappersParams,
	RemovedWrapperNodeParams,
	ReplaceWrapperParams,
	TypePairing,
	WalkNodeParams,
	WrapperRef,
	WrapperNodeParams,
	WrapperPairing,
	WrapperPlan,
} from './private-wrappers.types'
import type { Config } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'

/**
 * The diff nodes of the `Private` wrappers of a matched element — vendor data the compared trees see through and so
 * never show —, each source wrapper paired with the instance's of its `type`, in order:
 *  - `modified` when the template changed its text, its other attributes (a `source`) or, holding a vendor's XML, the
 *    content (`contentReplaced`, the elements compared as a whole); `unchanged` otherwise; `added` when the instance
 *    holds none of that type, an empty one too;
 *  - `pairedAmongTwins` when either side holds several of one type under the element;
 * and each wrapper only the instance holds `removed` when the template writes that type elsewhere (the device's own
 * data, which the newer version no longer carries here), left unlisted otherwise (another tool's, the project's).
 */
export async function diffPrivateWrappers(
	sourceQuery: Core.Query<Config> | Core.Transaction<Config>,
	params: DiffPrivateWrappersParams,
): Promise<DiffNode[]> {
	const plan = await planWrappers(sourceQuery, params)
	return [
		...plan.pairs.map((pair) => wrapperNode({ pair })),
		...plan.removed.map((wrapper) => removedWrapperNode({ wrapper })),
	]
}

/** The diff node of one wrapper of the template, against the instance's of its type. */
function wrapperNode(params: WrapperNodeParams): DiffNode {
	const { source, instance, twins } = params.pair
	const twin = twins ? { pairedAmongTwins: true as const } : {}
	if (!instance) {
		return {
			change: 'added',
			tagName: source.record.tagName,
			sourceRef: toRef(source.record),
			children: [],
			...(params.pair.waits ? { requiresDecision: params.pair.waits } : {}),
			...twin,
		}
	}
	const matched = {
		tagName: source.record.tagName,
		sourceRef: toRef(source.record),
		instanceRef: toRef(instance.record),
	}
	const before = instance.record.value.trim()
	const after = source.record.value.trim()
	const attributeChanges = attributeChangesOf({ source: source.record, instance: instance.record })
	const contentReplaced =
		contentSignature({ elements: source.elements }) !==
		contentSignature({ elements: instance.elements })
	if (before === after && attributeChanges.length === 0 && !contentReplaced) {
		return { change: 'unchanged', ...matched, children: [], ...twin }
	}
	return {
		change: 'modified',
		...matched,
		children: [],
		...(before !== after ? { textChange: { before, after } } : {}),
		...(attributeChanges.length > 0 ? { attributeChanges } : {}),
		...(contentReplaced ? { contentReplaced: true as const } : {}),
		...twin,
	}
}

function removedWrapperNode(params: RemovedWrapperNodeParams): DiffNode {
	return {
		change: 'removed',
		tagName: params.wrapper.record.tagName,
		instanceRef: toRef(params.wrapper.record),
		children: [],
		...(params.wrapper.waits ? { requiresDecision: params.wrapper.waits } : {}),
	}
}

/**
 * Write what {@link diffPrivateWrappers} lists for a matched element, each wrapper gated by its own decision: the
 * template's text, attributes and content on the instance's wrapper in place (the project's twins keep their order), a
 * copy of the template's wrapper when the instance holds none of that type, the wrapper deleted when it is removed.
 */
export async function reconcilePrivateWrappers(
	tx: Core.Transaction<Config>,
	params: ReconcilePrivateWrappersParams,
): Promise<void> {
	const { sourceQuery, sourceNode, instanceRecord, accepted, removalBase, ownerTypes } = params
	const plan = await planWrappers(sourceQuery, {
		targetQuery: tx,
		sourceNode,
		instanceNode: instanceRecord,
		removalBase,
		ownerTypes,
	})
	for (const { source, instance } of plan.pairs) {
		if (accepted && !accepted.sourceIds.has(source.record.id)) continue
		if (!instance) await addWrapper(tx, { sourceQuery, source, instanceRecord })
		else await replaceWrapper(tx, { sourceQuery, source, instance })
	}
	for (const wrapper of plan.removed) {
		if (accepted && !accepted.instanceIds.has(wrapper.record.id)) continue
		await tx.any.delete(wrapper.record)
	}
}

/** A copy of the template's wrapper under the instance's element, its elements copied in order. */
async function addWrapper(tx: Core.Transaction<Config>, params: AddWrapperParams): Promise<void> {
	const { sourceQuery, source, instanceRecord } = params
	const attributes = await sourceQuery.any.getAttributes(source.record)
	const wrapper = await tx.any.addChild(instanceRecord, {
		tagName: source.record.tagName,
		attributes,
		value: source.record.value,
	})
	await copyElements(tx, { sourceQuery, source, target: wrapper })
}

/** The template's text, attributes and content on the instance's wrapper, where it stands. */
async function replaceWrapper(
	tx: Core.Transaction<Config>,
	params: ReplaceWrapperParams,
): Promise<void> {
	const { sourceQuery, source, instance } = params
	const attributeChanges = attributeChangesOf({ source: source.record, instance: instance.record })
	const textChanged = instance.record.value.trim() !== source.record.value.trim()
	const contentReplaced =
		contentSignature({ elements: source.elements }) !==
		contentSignature({ elements: instance.elements })
	if (attributeChanges.length === 0 && !textChanged && !contentReplaced) return
	await tx.any.update(instance.record, {
		...(attributeChanges.length > 0
			? {
					attributes: Object.fromEntries(
						attributeChanges.map((change) => [change.name, change.after]),
					) as Record<string, string>,
				}
			: {}),
		...(textChanged ? { value: source.record.value } : {}),
	})
	if (!contentReplaced) return
	for (const element of instance.elements) await tx.any.delete(element)
	await copyElements(tx, { sourceQuery, source, target: instance.record })
}

/** What an opaque wrapper holds, copied faithfully into another wrapper, in order. */
async function copyElements(
	tx: Core.Transaction<Config>,
	params: CopyElementsParams,
): Promise<void> {
	for (const element of params.source.elements) {
		await deep(tx, {
			sourceQuery: params.sourceQuery,
			ref: toRef(element) as never,
			targetParent: toRef(params.target) as never,
			withTypes: false,
		})
	}
}

/**
 * The compared wrappers of the source element, each with the instance's wrapper of the same `type` not paired yet —
 * whatever it holds, nothing included —, and the instance's wrappers left unpaired.
 */
async function pairWrappers(
	sourceQuery: Core.Query<Config> | Core.Transaction<Config>,
	params: PairWrappersParams,
): Promise<WrapperPairing> {
	const { targetQuery, sourceNode, instanceNode } = params
	const sourceWrappers = await readWrappers(sourceQuery, { element: sourceNode })
	const instanceWrappers = await readWrappers(targetQuery, { element: instanceNode })
	const { pairs, unpaired } = pairByType({ left: sourceWrappers, right: instanceWrappers })
	return {
		pairs: pairs.map(({ left, right }) => ({
			source: left,
			instance: right,
			twins:
				countOfType({ wrappers: sourceWrappers, type: left.type }) > 1 ||
				countOfType({ wrappers: instanceWrappers, type: left.type }) > 1,
		})),
		unpaired,
		sourceWrappers,
		instanceWrappers,
	}
}

function countOfType(params: CountOfTypeParams): number {
	return params.wrappers.filter((wrapper) => wrapper.type === params.type).length
}

/** Each wrapper on the left with the first of its `type` on the right not paired yet, in order; the right left over. */
function pairByType(params: PairByTypeParams): TypePairing {
	const pairs: TypePairing['pairs'] = []
	const paired = new Set<string>()
	for (const left of params.left) {
		const right = params.right.find(
			(candidate) => !paired.has(candidate.record.id) && candidate.type === left.type,
		)
		if (right) paired.add(right.record.id)
		pairs.push({ left, right })
	}
	return { pairs, unpaired: params.right.filter((wrapper) => !paired.has(wrapper.record.id)) }
}

/**
 * What an update does with the wrappers of a matched element, report and apply alike: the pairs to list and write, and
 * the instance wrappers to remove. Given the version of the file the IED was placed from, the project's deletion of a
 * wrapper the newer version still carries stays (unchanged since that version) or waits for a decision (changed), and a
 * wrapper the newer version dropped waits for a decision when the project changed it.
 */
async function planWrappers(
	sourceQuery: Core.Query<Config> | Core.Transaction<Config>,
	params: DiffPrivateWrappersParams,
): Promise<WrapperPlan> {
	const { sourceNode, instanceNode, removalBase } = params
	const pairing = await pairWrappers(sourceQuery, params)
	if (pairing.sourceWrappers.length === 0 && pairing.instanceWrappers.length === 0) {
		return { pairs: [], removed: [] }
	}
	const basePairing = removalBase.kind === 'template-base' ? removalBase.pairing : undefined
	const baseOfTheirs = baseWrappersOf({ removalBase, node: sourceNode, side: 'theirs' })
	const baseOfProject = baseWrappersOf({ removalBase, node: instanceNode, side: 'project' })
	const [theirsBase, projectBase] = await Promise.all([baseOfTheirs, baseOfProject])
	const deletedBySource = new Map(
		theirsBase
			? pairByType({ left: pairing.sourceWrappers, right: theirsBase }).pairs.flatMap(
					({ left, right }) => (right ? [[left.record.id, right] as const] : []),
				)
			: [],
	)
	const baseOfInstance = new Map(
		projectBase
			? pairByType({ left: pairing.instanceWrappers, right: projectBase }).pairs.flatMap(
					({ left, right }) => (right ? [[left.record.id, right] as const] : []),
				)
			: [],
	)

	const pairs: WrapperPlan['pairs'] = []
	for (const pair of pairing.pairs) {
		const base = pair.instance ? undefined : deletedBySource.get(pair.source.record.id)
		// the project deleted it, the newer version still carries it unchanged: it stays deleted
		if (base && fingerprintOf({ wrapper: base }) === fingerprintOf({ wrapper: pair.source }))
			continue
		pairs.push(base ? { ...pair, waits: 'deleted-but-changed' } : pair)
	}
	const owned = params.ownerTypes
	const removed: WrapperPlan['removed'] = pairing.unpaired.flatMap((wrapper) => {
		const base = baseOfInstance.get(wrapper.record.id)
		// the newer version dropped what the version the IED was placed from held
		if (basePairing && base) {
			return [
				{
					...wrapper,
					...(fingerprintOf({ wrapper: base }) !== fingerprintOf({ wrapper })
						? { waits: 'removed-but-changed' as const }
						: {}),
				},
			]
		}
		// of a type the newer version writes elsewhere: the device's own data. Another tool's is left alone
		return owned.has(wrapper.type) ? [wrapper] : []
	})
	return { pairs, removed }
}

/** The compared wrappers the version of the file the IED was placed from held on the element paired with this one. */
async function baseWrappersOf(
	params: BaseWrappersOfParams,
): Promise<ComparedWrapper[] | undefined> {
	const { removalBase, node, side } = params
	if (removalBase.kind !== 'template-base' || !removalBase.pairing) return undefined
	const { pairing } = removalBase
	const baseId = (side === 'theirs' ? pairing.theirsToBase : pairing.projectToBase).get(node.id)
	const baseNode = baseId ? pairing.baseById.get(baseId) : undefined
	return baseNode ? readWrappers(removalBase.query, { element: baseNode }) : undefined
}

/** What a wrapper holds, as a string equal for equal content: its text, its attributes but `type`, its elements. */
function fingerprintOf(params: FingerprintOfParams): string {
	const { wrapper } = params
	return JSON.stringify([
		wrapper.record.value.trim(),
		[...wrapper.record.attributes]
			.filter((attribute) => attribute.name !== 'type')
			.map((attribute) => [attribute.name, attribute.value])
			.sort(([a], [b]) => String(a).localeCompare(String(b))),
		contentSignature({ elements: wrapper.elements }),
	])
}

/**
 * The SCL `Private` wrappers directly under an element that hold text, nothing, or a vendor's XML only: a wrapper of
 * the dialecte's own extension, holding elements the definition knows, is walked, never compared.
 */
async function readWrappers(
	reader: Core.Query<Config> | Core.Transaction<Config>,
	params: ReadWrappersParams,
): Promise<ComparedWrapper[]> {
	const { element } = params
	const refs = element.children.filter((childRef) => isTransparentElement(childRef.tagName))
	if (refs.length === 0) return []
	// the element's wrappers read at once
	const records = await reader.any.getRecords(refs)
	const surfaced = element.tree.filter((child) => child.parent && child.parent.id !== element.id)
	const wrappers: ComparedWrapper[] = []
	for (const record of records) {
		if (!record || !isOwnTransparentElement({ record })) continue
		const type = readAttribute({ record, name: 'type', defaults: 'none' })
		const elements = surfaced.filter((child) => child.parent?.id === record.id)
		if (elements.some((child) => holdsKnownElement({ element: child }))) continue
		wrappers.push({ record, type, kind: elements.length > 0 ? 'opaque' : 'leaf', elements })
	}
	return wrappers
}

/**
 * The `type`s of the SCL `Private`s the newer version's IED holds: the tool that wrote it owns them. Read once per run,
 * from the IED's subtree only: a type found elsewhere in the file is not the device's.
 */
export async function readOwnerTypes(params: OwnerTypesParams): Promise<ReadonlySet<string>> {
	const refs = collectWrapperRefs({ node: params.tree })
	if (refs.length === 0) return new Set()
	const records = await params.sourceQuery.any.getRecords(refs)
	return new Set(
		records
			.filter((record) => record !== undefined && isOwnTransparentElement({ record }))
			.map((record) => readAttribute({ record: record!, name: 'type', defaults: 'none' })),
	)
}

function collectWrapperRefs(params: WalkNodeParams): WrapperRef[] {
	return [
		...params.node.children.filter((childRef) => isTransparentElement(childRef.tagName)),
		...params.node.tree.flatMap((child) => collectWrapperRefs({ node: child })),
	]
}

/** The wrapper's attributes but its `type`, each as `name=value`: what a pair of wrappers is compared on. */
function attributeChangesOf(params: AttributeChangesParams) {
	function attributesOf(record: AttributeChangesParams['source']) {
		return new Map(
			record.attributes
				.filter((attribute) => attribute.name !== 'type')
				.map((attribute) => [attribute.name, attribute.value] as const),
		)
	}
	const source = attributesOf(params.source)
	const instance = attributesOf(params.instance)
	const names = [...new Set([...source.keys(), ...instance.keys()])]
	return names
		.filter((name) => source.get(name) !== instance.get(name))
		.map((name) => ({
			name,
			...(instance.has(name) ? { before: instance.get(name) } : {}),
			...(source.has(name) ? { after: source.get(name) } : {}),
		}))
}

/**
 * What the elements hold, as a string equal for equal content: qualified tag, attributes sorted by their qualified
 * name, trimmed text and children in order; whitespace between elements ignored.
 */
function contentSignature(params: ContentSignatureParams): string {
	return JSON.stringify(params.elements.map((element) => elementSignature({ element })))
}

function elementSignature(params: ElementSignatureParams): unknown {
	const { element } = params
	return [
		element.namespace.uri,
		element.tagName,
		element.attributes
			.map((attribute) => [
				`${'namespace' in attribute ? attribute.namespace.uri : ''}|${attribute.name}`,
				attribute.value,
			])
			.sort(([a], [b]) => String(a).localeCompare(String(b))),
		element.value.trim(),
		element.tree.map((child) => elementSignature({ element: child })),
	]
}
