import { SUPERVISION_REFERENCE_ATTRIBUTE } from '../constants/supervision.constants'
import { raiseParamRevs } from './raise-param-revs'

import type { WriteSupervisionParams } from './subscribe-supervision.types'
import type { SubscribeSupervisions } from './subscribe.types'
import type { Config, Scl } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'

/**
 * Writes what the plan says: the reference to the control block into the `setSrcRef` of the free supervising logical
 * node (into the empty `Val` it holds, else a new one; the data object and `setSrcRef` it lacks are created first),
 * then the parameter revisions of that node and of the `LN0` of its logical device raised once. A plan that leaves the
 * supervision to `implement` writes nothing and is listed.
 */
export async function writeSupervision(
	params: WriteSupervisionParams,
): Promise<SubscribeSupervisions> {
	const { tx, context, plan } = params
	if (plan.kind === 'none') {
		return { assigned: [], leftToImplement: [], paramRevs: [], paramRevsNotRaised: [] }
	}
	if (plan.kind === 'left') {
		return {
			assigned: [],
			leftToImplement: [plan.left],
			paramRevs: [],
			paramRevsNotRaised: [],
		}
	}
	const { free, reference } = plan
	const dai = await referenceHolder({ tx, plan })
	if (free.emptyVal) await tx.any.update(free.emptyVal, { value: reference })
	else await tx.any.addChild(dai, { tagName: 'Val', attributes: {}, value: reference })
	const { raised, notRaised } = await raiseParamRevs({ tx, context, logicalNodes: [free.node] })
	return {
		assigned: [dai],
		leftToImplement: [],
		paramRevs: raised,
		paramRevsNotRaised: notRaised,
	}
}

/** The `setSrcRef` data attribute instance of the free node, created with its data object when the node lacks them. */
async function referenceHolder(params: {
	tx: Core.Transaction<Config>
	plan: Extract<WriteSupervisionParams['plan'], { kind: 'assign' }>
}): Promise<Scl.Ref<'DAI'>> {
	const { tx, plan } = params
	const { free, dataObject } = plan
	if (free.dai) return { tagName: 'DAI', id: free.dai.id }
	const doi =
		free.doi ??
		(await tx.any.addChild(free.node.ref, { tagName: 'DOI', attributes: { name: dataObject } }))
	const created = await tx.any.addChild(
		{ tagName: 'DOI', id: doi.id },
		{ tagName: 'DAI', attributes: { name: SUPERVISION_REFERENCE_ATTRIBUTE } },
	)
	return { tagName: 'DAI', id: created.id }
}
