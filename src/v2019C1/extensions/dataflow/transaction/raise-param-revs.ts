import { PARAMETER_REVISION } from '../constants/supervision.constants'
import { readTypeAttributeValues } from '../query/read-type-attribute-values'
import { namedChildrenOfEach } from '../query/supervisions'

import { raisePairedRevision } from '@/v2019C1/extensions/lifecycle/engine/revision-raises'

import type { IedNode } from '../query/ied-section.types'
import type {
	NamePlate,
	ParamRevChange,
	ParamRevNotRaised,
	RaiseParamRevsParams,
	RaisedParamRevs,
} from './param-rev.types'
import type { Config } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'

/**
 * Raises the parameter revision (`NamPlt` / `paramRev`) of the logical nodes given and of the `LN0` of each one's
 * logical device, once each, for a parameter value written or cleared in the configuration file: the revision the
 * update of an IED raises, by 10000 (`raisePairedRevision`). The revision is the one the logical node states: its instance's
 * value, else the value its type gives (then the instance takes the data object, data attribute and value it lacks).
 * A logical node that states none is left as it is; one whose revision is no `INT32`, or that 10000 takes past it, is
 * not raised and listed (`notRaised`). One read per level whatever the
 * number of logical nodes, and one of the types and their values only when an instance states none.
 *
 * @internal
 */
export async function raiseParamRevs(params: RaiseParamRevsParams): Promise<RaisedParamRevs> {
	const { tx, context, logicalNodes } = params
	const { query } = context
	const devices = new Set(logicalNodes.flatMap((node) => (node.ldevice ? [node.ldevice.id] : [])))
	const { logicalNodes: all } = await context.iedSection()
	const raised = new Set(logicalNodes.map((node) => node.record.id))
	const targets = all.filter(
		(node) =>
			raised.has(node.record.id) ||
			(node.record.tagName === 'LN0' && node.ldevice && devices.has(node.ldevice.id)),
	)
	const plates = await readNamePlates({ query, targets })
	const typeValues = await readTypeValues({ query, plates: plates.filter(({ val }) => !val) })
	const changes: ParamRevChange[] = []
	const refused: ParamRevNotRaised[] = []
	for (const plate of plates) {
		const from = plate.val?.value ?? typeValues.get(plate.node.record.id)
		if (from === undefined) continue
		const next = raisePairedRevision({ file: from, project: from })
		if ('refusal' in next) {
			refused.push({
				logicalNode: plate.node.ref,
				...(plate.val ? { val: { tagName: 'Val' as const, id: plate.val.id } } : {}),
				value: next.value,
				refusal: next.refusal,
			})
			continue
		}
		const val = await writeRevision({ tx, plate, to: next.next })
		changes.push({ val, from, to: next.next })
	}
	return { raised: changes, notRaised: refused }
}

/** The name plate revision each logical node holds, in the order given: one read per level. */
async function readNamePlates(params: {
	query: Core.Query<Config>
	targets: readonly IedNode<'LN' | 'LN0'>[]
}): Promise<NamePlate[]> {
	const { query, targets } = params
	const dataObjects = await namedChildrenOfEach({
		query,
		parents: targets.map(({ record }) => ({ record, name: PARAMETER_REVISION.object })),
		tagName: 'DOI',
	})
	const attributes = await namedChildrenOfEach({
		query,
		parents: dataObjects.map(({ child }) => ({
			record: child,
			name: PARAMETER_REVISION.attribute,
		})),
		tagName: 'DAI',
	})
	const valuesOfEach =
		attributes.length > 0
			? await query.any.getChildrenOfEach(
					attributes.map(({ child }) => child),
					{ tagName: 'Val' },
				)
			: []
	const firstDataObject = firstIndexByParent({ entries: dataObjects })
	const firstAttribute = firstIndexByParent({ entries: attributes })
	return targets.map((node, index) => {
		const doiIndex = firstDataObject.get(index)
		const daiIndex = doiIndex === undefined ? undefined : firstAttribute.get(doiIndex)
		return {
			node,
			doi: doiIndex === undefined ? undefined : dataObjects[doiIndex].child,
			dai: daiIndex === undefined ? undefined : attributes[daiIndex].child,
			val: daiIndex === undefined ? undefined : valuesOfEach[daiIndex]?.[0],
		}
	})
}

/** The index of the first entry of each parent, one pass whatever the number of parents. */
function firstIndexByParent(params: {
	entries: readonly { parent: number }[]
}): Map<number, number> {
	const first = new Map<number, number>()
	params.entries.forEach(({ parent }, index) => {
		if (!first.has(parent)) first.set(parent, index)
	})
	return first
}

/** The revision the type of each logical node gives (by the logical node's id), for those the instance states none. */
async function readTypeValues(params: {
	query: Core.Query<Config>
	plates: readonly NamePlate[]
}): Promise<ReadonlyMap<string, string>> {
	const { query, plates } = params
	const found = await readTypeAttributeValues(query, {
		nodes: plates.map(({ node }) => ({
			record: node.record,
			dataObject: PARAMETER_REVISION.object,
		})),
		attribute: PARAMETER_REVISION.attribute,
	})
	return new Map(
		[...found].flatMap(([id, values]) => {
			const value = values[0]?.value
			return value === undefined ? [] : [[id, value] as const]
		}),
	)
}

/** Writes the revision: into the `Val` the instance holds, else into a new one under the data attribute and object it lacks. */
async function writeRevision(params: {
	tx: RaiseParamRevsParams['tx']
	plate: NamePlate
	to: string
}): Promise<ParamRevChange['val']> {
	const { tx, plate, to } = params
	if (plate.val) {
		await tx.any.update({ tagName: 'Val', id: plate.val.id }, { value: to })
		return { tagName: 'Val', id: plate.val.id }
	}
	const doi = plate.doi
		? { tagName: 'DOI' as const, id: plate.doi.id }
		: await tx.any.addChild(plate.node.ref, {
				tagName: 'DOI',
				attributes: { name: PARAMETER_REVISION.object },
			})
	const dai = plate.dai
		? { tagName: 'DAI' as const, id: plate.dai.id }
		: await tx.any.addChild(
				{ tagName: 'DOI', id: doi.id },
				{ tagName: 'DAI', attributes: { name: PARAMETER_REVISION.attribute } },
			)
	const created = await tx.any.addChild(
		{ tagName: 'DAI', id: dai.id },
		{ tagName: 'Val', attributes: {}, value: to },
	)
	return { tagName: 'Val', id: created.id }
}
