import { PARAMETER_REVISION } from '../constants/supervision.constants'
import { namedChildrenOfEach } from '../query/supervisions'

import { raisedRevision } from '@/v2019C1/extensions/lifecycle/engine/revision-raises'

import type { DataflowContext } from '../query/dataflow-context.types'
import type { IedNode } from '../query/ied-section.types'
import type { ParamRevChange } from './param-rev.types'
import type { Config } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'

// dialecte-allow duplicate-read: those read the `confRev` of control blocks; this reads the `NamPlt` `paramRev` of logical nodes
/**
 * Raises the parameter revision (`NamPlt` / `paramRev`) of the logical nodes given and of the `LN0` of each one's
 * logical device, once each, for a parameter value written or cleared in the configuration file: the revision the
 * update of an IED raises, by 10000 (`raisedRevision`). A logical node whose name plate states no revision, or one that
 * is no whole number, is left as it is. Three reads whatever the number of logical nodes.
 *
 * @internal
 */
export async function raiseParamRevs(params: {
	tx: Core.Transaction<Config>
	context: DataflowContext
	logicalNodes: readonly IedNode<'LN' | 'LN0'>[]
}): Promise<ParamRevChange[]> {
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
	const plates = await namedChildrenOfEach({
		query,
		parents: targets.map(({ record }) => ({ record, name: PARAMETER_REVISION.object })),
		tagName: 'DOI',
	})
	const revisions = await namedChildrenOfEach({
		query,
		parents: plates.map(({ child }) => ({ record: child, name: PARAMETER_REVISION.attribute })),
		tagName: 'DAI',
	})
	if (revisions.length === 0) return []
	const valuesOfEach = await query.any.getChildrenOfEach(
		revisions.map(({ child }) => child),
		{ tagName: 'Val' },
	)
	const changes: ParamRevChange[] = []
	for (const value of valuesOfEach.flat()) {
		const to = raisedRevision({ file: value.value ?? '', project: value.value ?? '' })
		if (to === undefined) continue
		const val = { tagName: 'Val', id: value.id } as const
		await tx.any.update(val, { value: to })
		changes.push({ val, from: value.value ?? '', to })
	}
	return changes
}
