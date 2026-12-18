import { mapFunctionLandings } from './copy-mapping-scope'

import {
	applicationPrimaryRefs,
	readApplicationSourceLevels,
} from '@/v2019C1/extensions/lifecycle/layers/application'
import {
	assertPlacementDecided,
	createLandingOf,
	resolveLevelLandings,
	resolvePrimaryPlacement,
} from '@/v2019C1/extensions/lifecycle/layers/topology'

import type { CopyLanding, ResolveCopyLandingParams } from './copy.types'

/**
 * Where a copy lands what it copies, read before anything is written, as its report lists it: the levels its primaries
 * (the copied Application and the functions it composes) sit on in the source, each placing what it holds where its row says (`resolvePrimaryPlacement` with `levels:
 * 'source'`), the copied root under the anchor. Nothing is placed while a row waits on the consumer
 * (`MAPPING_UNDECIDED`).
 */
export async function resolveCopyLanding(
	tx: ResolveCopyLandingParams['tx'],
	params: Omit<ResolveCopyLandingParams, 'tx'>,
): Promise<CopyLanding> {
	const { sourceQuery, applicationRef, functionRefs, anchor, decisionMappings, operation } = params
	// the levels the functions sit on, read once: the rows, and the level each function lands by
	const sourceLevels = await readApplicationSourceLevels({
		sourceQuery,
		applicationRef,
		functionRefs,
	})
	const { levels } = await resolvePrimaryPlacement(tx, {
		sourceQuery,
		primaryRefs: applicationPrimaryRefs({ applicationRef, functionRefs }),
		anchor,
		decisionMappings,
		levels: 'source',
		sourceLevels,
	})
	assertPlacementDecided({ placementLevels: levels, operation })
	const landings = resolveLevelLandings({ placementLevels: levels })
	const landingOf = createLandingOf({ landings })
	const functionLandings = mapFunctionLandings({ sourceLevels, landings })
	return { placeUnder: anchor, landingOf, functionLandings }
}
