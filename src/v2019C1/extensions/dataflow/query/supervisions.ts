import {
	IED_RELATIVE_REFERENCE_PREFIX,
	SUPERVISION_BY_CONTROL_BLOCK,
	SUPERVISION_KINDS,
	SUPERVISION_LN_TAG,
	SUPERVISION_REFERENCE_ATTRIBUTE,
	UUID_REFERENCE_PREFIX,
} from '../constants/supervision.constants'

import { invariant } from '@dialecte/core/utils'

import { readAttribute } from '@/v2019C1/helpers'

import type { Supervision } from '../dataflow.types'
import type { DataflowContext } from './dataflow-context.types'
import type { ControlBlockNode, IedNode } from './ied-section.types'
import type {
	FreeSupervision,
	IndexedSupervision,
	SupervisionIndex,
	SupervisionKind,
} from './supervisions.types'
import type { Config, Scl } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'

/**
 * Reads the supervisions of the document once: the LGOS / LSVS logical nodes the IED section holds,
 * then their supervising data objects, those data objects' `setSrcRef` and its values, one read per
 * level whatever their number (none when the document holds no LGOS / LSVS).
 */
export async function readSupervisionIndex(params: {
	context: DataflowContext
}): Promise<SupervisionIndex> {
	const { context } = params
	const { query } = context
	const { logicalNodes } = await context.iedSection()
	const supervising = logicalNodes.flatMap((node) => {
		const kind = supervisionKindOf(node)
		return kind ? [{ node, kind }] : []
	})
	const byValue = new Map<string, IndexedSupervision>()
	const free = new Map<string, FreeSupervision[]>()
	if (supervising.length === 0) return createSupervisionIndex({ byValue, free })

	const { dataObjects, references, valuesOfEach } = await readSupervisingReferences({
		query,
		supervising,
	})

	for (const { key, free: unassigned } of freeSupervisionsOf({
		supervising,
		dataObjects,
		references,
		valuesOfEach,
	})) {
		free.set(key, [...(free.get(key) ?? []), unassigned])
	}

	let position = 0
	for (let referenceIndex = 0; referenceIndex < references.length; referenceIndex++) {
		const reference = references[referenceIndex]
		const dataObject = dataObjects[reference.parent]
		const { node, kind } = supervising[dataObject.parent]
		const values = valuesOfEach[referenceIndex] ?? []
		for (const value of values) {
			const key = supervisionKey({
				iedId: node.ied.id,
				lnClass: kind.lnClass,
				value: value.value ?? '',
			})
			if (!byValue.has(key)) {
				byValue.set(key, {
					supervision: {
						ln: { tagName: 'LN', id: node.record.id },
						doi: { tagName: 'DOI', id: dataObject.child.id },
						dai: { tagName: 'DAI', id: reference.child.id },
						val: { tagName: 'Val', id: value.id },
					},
					position,
				})
			}
			position++
		}
	}
	return createSupervisionIndex({ byValue, free })
}

/**
 * The index over the supervisions read: the supervision of a control block in a subscriber IED is
 * the first (in document order) whose value names the control block in one of its reference forms;
 * `undefined` for a control block that is not supervised (a report control block) or no match.
 * Each pair is answered once for the call. The free ones of an IED and a class are the logical nodes whose `setSrcRef`
 * holds no value (absent or only empty), in document order: those without the data object or the `setSrcRef` are not
 * among them.
 */
function createSupervisionIndex(params: {
	byValue: ReadonlyMap<string, IndexedSupervision>
	free: ReadonlyMap<string, readonly FreeSupervision[]>
}): SupervisionIndex {
	const { byValue, free } = params
	const answers = new Map<string, Supervision | undefined>()
	return {
		supervisionOf({ controlBlock, subscriber }) {
			const answerKey = JSON.stringify([controlBlock.record.id, subscriber.id])
			if (!answers.has(answerKey)) {
				answers.set(answerKey, findSupervision({ byValue, controlBlock, subscriber }))
			}
			return answers.get(answerKey)
		},
		freeOf({ subscriber, lnClass }) {
			return free.get(freeKey({ iedId: subscriber.id, lnClass })) ?? []
		},
	}
}

/** The supervision of a control block in a subscriber IED, looked up for each reference form. */
function findSupervision(params: {
	byValue: ReadonlyMap<string, IndexedSupervision>
	controlBlock: ControlBlockNode
	subscriber: Scl.Ref<'IED'>
}): Supervision | undefined {
	const { byValue, controlBlock, subscriber } = params
	const kind =
		SUPERVISION_BY_CONTROL_BLOCK[
			controlBlock.record.tagName as keyof typeof SUPERVISION_BY_CONTROL_BLOCK
		]
	if (!kind) return undefined
	const found = referenceFormsOf({ controlBlock, subscriber }).flatMap((value) => {
		const indexed = byValue.get(
			supervisionKey({ iedId: subscriber.id, lnClass: kind.lnClass, value }),
		)
		return indexed ? [indexed] : []
	})
	return found.sort((first, second) => first.position - second.position)[0]?.supervision
}

/**
 * The reference a subscribe writes to a `setSrcRef` for a control block: `<ldName>/LLN0.<name>` when its logical device
 * has an `ldName`, else `<IED name><inst>/LLN0.<name>`; the control block's own, whatever the subscriber.
 */
export function writtenReferenceOf(params: { controlBlock: ControlBlockNode }): string {
	const { record, ancestry } = params.controlBlock
	const name = attributeOf({ record, name: 'name' })
	const ied = ancestry.find((ancestor) => ancestor.tagName === 'IED')
	const ldevice = ancestry.findLast((ancestor) => ancestor.tagName === 'LDevice')
	invariant(name && ied && ldevice, {
		key: 'ASSERTION_FAILED',
		detail: 'a control block is named and held by a logical device of an IED',
	})
	const ldName = attributeOf({ record: ldevice, name: 'ldName' })
	const place =
		ldName ??
		`${attributeOf({ record: ied, name: 'name' }) ?? ''}${attributeOf({ record: ldevice, name: 'inst' }) ?? ''}`
	return `${place}/LLN0.${name}`
}

/**
 * The forms a reference to the control block takes inside SCL: by the logical device name when it
 * has one (`<ldName>/LLN0.<name>`), by its default name (`<IED name><inst>/LLN0.<name>`, the form
 * files carry even beside an `ldName`), relative inside its own IED (`@<inst>/LLN0.<name>`), and by
 * a uuid replacing the hierarchy down to the element it names: the logical device's
 * (`#UID<uuid>/LLN0.<name>`), the LN0's (`#UID<uuid>.<name>`) or the control block's own
 * (`#UID<uuid>`).
 */
export function referenceFormsOf(params: {
	controlBlock: ControlBlockNode
	subscriber: Scl.Ref<'IED'>
}): string[] {
	const { controlBlock, subscriber } = params
	const { record, ancestry } = controlBlock
	const name = attributeOf({ record, name: 'name' })
	const uuid = attributeOf({ record, name: 'uuid' })
	const ied = ancestry.find((ancestor) => ancestor.tagName === 'IED')
	const ldevice = ancestry.findLast((ancestor) => ancestor.tagName === 'LDevice')
	const ln0 = ancestry.findLast((ancestor) => ancestor.tagName === 'LN0')
	const forms: string[] = uuid ? [`${UUID_REFERENCE_PREFIX}${uuid}`] : []
	if (!name || !ldevice || !ln0 || !ied) return forms

	const iedName = attributeOf({ record: ied, name: 'name' }) ?? ''
	const inst = attributeOf({ record: ldevice, name: 'inst' }) ?? ''
	const ldName = attributeOf({ record: ldevice, name: 'ldName' })
	const ldeviceUuid = attributeOf({ record: ldevice, name: 'uuid' })
	const ln0Uuid = attributeOf({ record: ln0, name: 'uuid' })
	const lnName = attributeOf({ record: ln0, name: 'lnClass' }) ?? ''
	const objectPath = `/${lnName}.${name}`
	if (ldName) forms.push(`${ldName}${objectPath}`)
	forms.push(`${iedName}${inst}${objectPath}`)
	if (controlBlock.ied.id === subscriber.id) {
		forms.push(`${IED_RELATIVE_REFERENCE_PREFIX}${inst}${objectPath}`)
	}
	if (ldeviceUuid) forms.push(`${UUID_REFERENCE_PREFIX}${ldeviceUuid}${objectPath}`)
	if (ln0Uuid) forms.push(`${UUID_REFERENCE_PREFIX}${ln0Uuid}.${name}`)
	return forms
}

/** How a logical node supervises a control block, when it is an `LN` of a supervising class. */
function supervisionKindOf(node: IedNode<'LN' | 'LN0'>): SupervisionKind | undefined {
	if (node.record.tagName !== SUPERVISION_LN_TAG) return undefined
	const lnClass = attributeOf({ record: node.record, name: 'lnClass' })
	return SUPERVISION_KINDS.find((kind) => kind.lnClass === lnClass)
}

/**
 * The children of the tag of each parent whose `name` is the one given, with the position of their
 * parent, in document order: one store read for every parent. Not `readSignalChildrenOfEach`: that
 * one reads the signal tags of parents given by ref; this one keeps the children of one tag by name.
 */
// dialecte-allow shared-export-changed: also read by the paramRev raise of the transaction folder, which names its children the same way
export async function namedChildrenOfEach(params: {
	query: Core.Query<Config>
	parents: readonly { record: Core.AnyRawRecord; name: string }[]
	tagName: 'DOI' | 'DAI'
}): Promise<{ parent: number; child: Core.AnyTrackedRecord }[]> {
	const { query, parents, tagName } = params
	if (parents.length === 0) return []
	const childrenOfEach = await query.any.getChildrenOfEach(
		parents.map(({ record }) => record),
		{ tagName },
	)
	return parents.flatMap(({ name }, parent) =>
		(childrenOfEach[parent] ?? [])
			.filter((child) => attributeOf({ record: child, name: 'name' }) === name)
			.map((child) => ({ parent, child })),
	)
}

/** The attribute of a record as written, `undefined` when absent or empty. */
export function attributeOf(params: {
	record: Core.AnyRawRecord
	name: string
}): string | undefined {
	return readAttribute({ ...params, defaults: 'none' }) || undefined
}

/** The supervising data objects, their `setSrcRef` and its values, one read per level. */
async function readSupervisingReferences(params: {
	query: Core.Query<Config>
	supervising: readonly { node: IedNode<'LN' | 'LN0'>; kind: SupervisionKind }[]
}): Promise<{
	dataObjects: { parent: number; child: Core.AnyTrackedRecord }[]
	references: { parent: number; child: Core.AnyTrackedRecord }[]
	valuesOfEach: readonly (readonly Core.AnyTrackedRecord[])[]
}> {
	const { query, supervising } = params
	const dataObjects = await namedChildrenOfEach({
		query,
		parents: supervising.map(({ node, kind }) => ({ record: node.record, name: kind.dataObject })),
		tagName: 'DOI',
	})
	const references = await namedChildrenOfEach({
		query,
		parents: dataObjects.map(({ child }) => ({
			record: child,
			name: SUPERVISION_REFERENCE_ATTRIBUTE,
		})),
		tagName: 'DAI',
	})
	const valuesOfEach =
		references.length > 0
			? await query.any.getChildrenOfEach(
					references.map(({ child }) => child),
					{ tagName: 'Val' },
				)
			: []
	return { dataObjects, references, valuesOfEach }
}

/**
 * The supervising logical nodes whose `setSrcRef` holds no value, in document order: one without the data object, one
 * with it but without `setSrcRef`, and each `setSrcRef` holding no `Val` or only empty ones.
 * The data objects and references are grouped by their parent once.
 */
function freeSupervisionsOf(params: {
	supervising: readonly { node: IedNode<'LN' | 'LN0'>; kind: SupervisionKind }[]
	dataObjects: readonly { parent: number; child: Core.AnyTrackedRecord }[]
	references: readonly { parent: number; child: Core.AnyTrackedRecord }[]
	valuesOfEach: readonly (readonly Core.AnyTrackedRecord[])[]
}): { key: string; free: FreeSupervision }[] {
	const { supervising, dataObjects, references, valuesOfEach } = params
	const dataObjectsOf = groupByParent({ entries: dataObjects })
	const referencesOf = groupByParent({ entries: references })
	return supervising.flatMap(({ node, kind }, index) => {
		const key = freeKey({ iedId: node.ied.id, lnClass: kind.lnClass })
		const own = dataObjectsOf.get(index) ?? []
		if (own.length === 0) return [{ key, free: { node } }]
		return own.flatMap(({ entry: dataObject, index: dataObjectIndex }) => {
			const doi = { tagName: 'DOI' as const, id: dataObject.child.id }
			const held = referencesOf.get(dataObjectIndex) ?? []
			if (held.length === 0) return [{ key, free: { node, doi } }]
			return held.flatMap(({ entry: reference, index: referenceIndex }) => {
				const values = valuesOfEach[referenceIndex] ?? []
				if (values.some((value) => value.value?.trim())) return []
				const emptyVal = values[0] && { tagName: 'Val' as const, id: values[0].id }
				return [
					{ key, free: { node, doi, dai: reference.child, ...(emptyVal ? { emptyVal } : {}) } },
				]
			})
		})
	})
}

/** The entries of each parent, in order, each with its own index: one pass whatever the number of parents. */
function groupByParent<Entry extends { parent: number }>(params: {
	entries: readonly Entry[]
}): ReadonlyMap<number, { entry: Entry; index: number }[]> {
	const grouped = new Map<number, { entry: Entry; index: number }[]>()
	params.entries.forEach((entry, index) => {
		const group = grouped.get(entry.parent) ?? []
		group.push({ entry, index })
		grouped.set(entry.parent, group)
	})
	return grouped
}

/** The key of the free supervisions of an IED and a class. */
function freeKey(params: { iedId: string; lnClass: string }): string {
	return JSON.stringify([params.iedId, params.lnClass])
}

/** The key of a supervision in the index. */
function supervisionKey(params: { iedId: string; lnClass: string; value: string }): string {
	const { iedId, lnClass, value } = params
	return JSON.stringify([iedId, lnClass, value])
}
