import type { CopyMappingScopeParams, MapFunctionLandingsParams } from './copy.types'
import type { Scl } from '@/v2019C1/config'
import type { TopologyStructuralTag } from '@/v2019C1/constants'
import type { CopyMappingScope } from '@/v2019C1/extensions/lifecycle/mapping'

/**
 * Where each copied function lands, by its record id: on the landing of the source level holding it, as its row says.
 * A function whose level has no row (one source level) is in none: it lands under the anchor.
 */
export function mapFunctionLandings(
	params: MapFunctionLandingsParams,
): Map<string, Scl.Ref<TopologyStructuralTag>> {
	const { sourceLevels, landings } = params
	// a level lands what it holds on a Substation, a VoltageLevel or a Bay: what admits a function
	const functionLandings = new Map<string, Scl.Ref<TopologyStructuralTag>>()
	for (const { sourceRef, primaryIds } of sourceLevels) {
		const landing = landings.get(sourceRef.id)
		if (!landing) continue
		for (const functionId of primaryIds) {
			functionLandings.set(functionId, landing as Scl.Ref<TopologyStructuralTag>)
		}
	}
	return functionLandings
}

/**
 * The scope a copy inside one document reuses its shared elements in (`ResolveMappingParams.copy`): its copied roots,
 * and every parent it lands them under — the anchor, and each function's landing when its level has a row.
 */
export function copyMappingScope(params: CopyMappingScopeParams): CopyMappingScope {
	const { anchor, functionLandings } = params
	const landings = new Map<string, Scl.Ref<Scl.ElementsOf>>()
	for (const landing of [anchor, ...(functionLandings?.values() ?? [])]) {
		if (landing.id) landings.set(landing.id, landing)
	}
	return {
		rootIds: new Set(params.rootIds),
		landingIds: [...landings.keys()],
		landings: [...landings.values()],
	}
}
