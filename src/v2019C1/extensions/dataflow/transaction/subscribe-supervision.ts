import { raiseParamRevs } from './raise-param-revs'

import type { DataflowContext } from '../query/dataflow-context.types'
import type { SupervisionPlan } from '../query/plan-subscriber-supervision.types'
import type { SubscribeSupervisions } from './subscribe.types'
import type { Config } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'

/**
 * Writes what the plan says: the reference to the control block into the `setSrcRef` of the free supervising logical
 * node (into the empty `Val` it holds, else a new one), then the parameter revisions of that node and of the `LN0` of its
 * logical device raised once. A plan that leaves the supervision to `implement` writes nothing and is listed.
 */
export async function writeSupervision(params: {
	tx: Core.Transaction<Config>
	context: DataflowContext
	plan: SupervisionPlan
}): Promise<SubscribeSupervisions> {
	const { tx, context, plan } = params
	if (plan.kind === 'none') return { assigned: [], leftToImplement: [], paramRevs: [] }
	if (plan.kind === 'left') return { assigned: [], leftToImplement: [plan.left], paramRevs: [] }
	const { free, reference } = plan
	const dai = { tagName: 'DAI', id: free.dai.id } as const
	if (free.emptyVal) await tx.any.update(free.emptyVal, { value: reference })
	else await tx.any.addChild(dai, { tagName: 'Val', attributes: {}, value: reference })
	const paramRevs = await raiseParamRevs({ tx, context, logicalNodes: [free.node] })
	return { assigned: [dai], leftToImplement: [], paramRevs }
}
