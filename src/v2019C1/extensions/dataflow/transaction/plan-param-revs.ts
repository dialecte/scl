import { PARAMETER_REVISION } from '../constants/supervision.constants'
import { readTypeAttributeValues } from '../query/read-type-attribute-values'
import { namedChildrenOfEach } from '../query/supervisions'

import { raisePairedRevision } from '@/v2019C1/extensions/lifecycle/engine/revision-raises'
import { readAttribute } from '@/v2019C1/helpers'

import type { IedNode } from '../query/ied-section.types'
import type {
	NamePlate,
	ParamRevNotRaised,
	PlanParamRevsParams,
	PlannedParamRevs,
	ParamRevPlan,
	PendingRecord,
} from './param-rev.types'
import type { Config } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'

// dialecte-allow duplicate-read: those read the `confRev` of control blocks; this reads the `NamPlt` `paramRev` of logical nodes
// dialecte-allow shared-export-changed: new here, shared with the commit's supervision bookkeeping step in hooks/before-commit, which plans the revisions it raises with it
/**
 * Decides the parameter revision (`NamPlt` / `paramRev`) raise of the logical nodes given and of the `LN0` of each
 * one's logical device, once each, for a parameter value written or cleared in the configuration file: the one
 * decision of the dataflow raise, made by `raisePairedRevision` (10000 above the revision, `INT32` bound). The revision
 * is the one the logical node states: its instance's value, else the value its type gives (then the instance takes the
 * data object, data attribute and value it lacks). A logical node that states none is left as it is; one whose revision
 * is no `INT32`, or that 10000 takes past it, is not raised and listed (`notRaised`). A revision whose `Val` `skip` names, or
 * whose missing parts `pending` shows created, is left to what wrote it, and one that has a part in `deleted` is not raised. One read per level whatever the number of logical nodes, and
 * one of the types and their values only when an instance states none. Reads, writes nothing.
 *
 * @internal
 */
export async function planParamRevs(params: PlanParamRevsParams): Promise<PlannedParamRevs> {
	const {
		context,
		logicalNodes,
		skip = new Set(),
		deleted = new Set(),
		pending = new Map<string, PendingRecord>(),
	} = params
	const { query } = context
	const devices = new Set(logicalNodes.flatMap((node) => (node.ldevice ? [node.ldevice.id] : [])))
	const { logicalNodes: all } = await context.iedSection()
	const raised = new Set(logicalNodes.map((node) => node.record.id))
	const targets = all.filter(
		(node) =>
			raised.has(node.record.id) ||
			(node.record.tagName === 'LN0' && node.ldevice && devices.has(node.ldevice.id)),
	)
	const createdUnder = indexByParent({ pending })
	const plates = (await readNamePlates({ query, targets })).filter(
		(plate) => !isWritten({ plate, skip, deleted, createdUnder }),
	)
	const typeValues = await readTypeValues({ query, plates: plates.filter(({ val }) => !val) })
	const raises: ParamRevPlan[] = []
	const notRaised: ParamRevNotRaised[] = []
	for (const plate of plates) {
		const from = plate.val?.value ?? typeValues.get(plate.node.record.id)
		if (from === undefined) continue
		const next = raisePairedRevision({ file: from, project: from })
		if ('refusal' in next) {
			notRaised.push({
				logicalNode: plate.node.ref,
				...(plate.val ? { val: { tagName: 'Val' as const, id: plate.val.id } } : {}),
				value: next.value,
				refusal: next.refusal,
			})
			continue
		}
		raises.push({ plate, from, to: next.next })
	}
	return { raises, notRaised }
}

/**
 * Whether the revision is left to what the transaction did to it: its `Val` written, a part of it deleted, or, where
 * the instance lacks a part, that part created (the data object under the node, the data attribute under the data
 * object, the `Val` under the data attribute). Another write to the name plate, or to what holds it, leaves it to be
 * raised.
 */
function isWritten(params: {
	plate: NamePlate
	skip: ReadonlySet<string>
	deleted: ReadonlySet<string>
	createdUnder: ReadonlyMap<string, readonly PendingRecord[]>
}): boolean {
	const { plate, skip, deleted, createdUnder } = params
	if ([plate.doi, plate.dai, plate.val].some((part) => part !== undefined && deleted.has(part.id)))
		return true
	if (plate.val) return skip.has(plate.val.id)
	return (
		(!plate.doi &&
			isCreatedUnder({
				records: createdUnder.get(plate.node.record.id),
				tagName: 'DOI',
				name: PARAMETER_REVISION.object,
			})) ||
		(plate.doi !== undefined &&
			!plate.dai &&
			isCreatedUnder({
				records: createdUnder.get(plate.doi.id),
				tagName: 'DAI',
				name: PARAMETER_REVISION.attribute,
			})) ||
		(plate.dai !== undefined &&
			isCreatedUnder({ records: createdUnder.get(plate.dai.id), tagName: 'Val' }))
	)
}

/** Whether one of the records, the children a write created under a holder, is the part of the name plate revision. */
function isCreatedUnder(params: {
	records: readonly PendingRecord[] | undefined
	tagName: 'DOI' | 'DAI' | 'Val'
	name?: string
}): boolean {
	const { records = [], tagName, name } = params
	return records.some(
		(record) =>
			record.tagName === tagName &&
			(name === undefined || readAttribute({ record, name: 'name', defaults: 'none' }) === name),
	)
}

/** The records of `pending` by the id of their parent, indexed once for every name plate. */
function indexByParent(params: {
	pending: ReadonlyMap<string, PendingRecord>
}): ReadonlyMap<string, readonly PendingRecord[]> {
	const index = new Map<string, PendingRecord[]>()
	for (const record of params.pending.values()) {
		if (!record.parent) continue
		index.set(record.parent.id, [...(index.get(record.parent.id) ?? []), record])
	}
	return index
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
