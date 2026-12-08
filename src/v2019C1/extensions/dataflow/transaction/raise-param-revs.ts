import { PARAMETER_REVISION } from '../constants/supervision.constants'
import { planParamRevs } from './plan-param-revs'

import type {
	ParamRevChange,
	NamePlate,
	RaiseParamRevsParams,
	RaisedParamRevs,
} from './param-rev.types'

// dialecte-allow duplicate-read: that one takes the values `unsubscribe` clears; this takes the logical nodes the verb names
/**
 * Raises the parameter revision (`NamPlt` / `paramRev`) of the logical nodes given and of the `LN0` of each one's
 * logical device, once each, for a parameter value written or cleared in the configuration file, as `planParamRevs`
 * decides it: 10000 above the revision its instance states, else its type gives (then the instance takes the data
 * object, data attribute and value it lacks). A revision it does not raise is listed (`notRaised`).
 *
 * It plans for logical nodes the verb names, where `clearedParamRevs` reads them from the values `unsubscribe` clears.
 *
 * @internal
 */
export async function raiseParamRevs(params: RaiseParamRevsParams): Promise<RaisedParamRevs> {
	const { tx, context, logicalNodes } = params
	const { raises, notRaised } = await planParamRevs({ context, logicalNodes })
	const raised: ParamRevChange[] = []
	for (const { plate, from, to } of raises) {
		const val = await writeRevision({ tx, plate, to })
		raised.push({ val, from, to })
	}
	return { raised, notRaised }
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
