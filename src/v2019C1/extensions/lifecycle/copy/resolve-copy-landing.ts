import { mapFunctionLandings } from './copy-mapping-scope'

import { applicationPrimaryRefs } from '@/v2019C1/extensions/lifecycle/layers/application'
import {
	assertPlacementDecided,
	createLandingOf,
	readSourceLevels,
	resolveLevelLandings,
	resolvePrimaryPlacement,
} from '@/v2019C1/extensions/lifecycle/layers/topology'

import type { CopyLanding, ResolveCopyLandingParams } from './copy.types'
import type {
	LandOutsideFunctionsParams,
	ResolveSourceLandingParams,
	SourceLandingRows,
} from './resolve-copy-landing.types'
import type { Scl } from '@/v2019C1/config'
import type { TopologyStructuralTag } from '@/v2019C1/constants'
import type { SourceLevel } from '@/v2019C1/extensions/lifecycle/layers/topology'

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
	const { levels, ...landing } = await resolveSourceLanding({
		reader: tx,
		sourceQuery,
		primaryRefs: applicationPrimaryRefs({ applicationRef, functionRefs }),
		standIns: [],
		anchor,
		decisionMappings,
	})
	assertPlacementDecided({ placementLevels: levels, operation })
	return landing
}

/**
 * The landing of a copy by source levels, for any primaries: what `resolveCopyLanding` reads for an Application and its
 * functions, with the rows it resolved (`levels`, decided or not: the report lists them, the apply refuses an undecided
 * one). A stand-in primary gives its level to the rows and nothing else: it is left out of the rows' primaries and of the
 * landings, the content of a level being what the real primaries hold.
 */
export async function resolveSourceLanding(
	params: ResolveSourceLandingParams,
): Promise<CopyLanding & SourceLandingRows> {
	const { reader, sourceQuery, primaryRefs, standIns, anchor, decisionMappings } = params
	const sourceLevels = await readCopyLevels({ sourceQuery, primaryRefs, standIns })
	const { levels } = await resolvePrimaryPlacement(reader, {
		sourceQuery,
		primaryRefs,
		anchor,
		decisionMappings,
		levels: 'source',
		sourceLevels,
	})
	const landings = resolveLevelLandings({ placementLevels: levels })
	const landingOf = createLandingOf({ landings })
	const functionLandings = mapFunctionLandings({ sourceLevels, landings })
	return {
		placeUnder: anchor as Scl.Ref<TopologyStructuralTag>,
		landingOf,
		functionLandings,
		levels,
	}
}

/** The levels the primaries sit on in the source, the rows of a copy: see `leaveStandInsOut`. One read. */
export async function readCopyLevels(params: {
	sourceQuery: ResolveSourceLandingParams['sourceQuery']
	primaryRefs: readonly Scl.Ref<Scl.ElementsOf>[]
	standIns: readonly Scl.Ref<Scl.ElementsOf>[]
}): Promise<SourceLevel[]> {
	const { sourceQuery, primaryRefs, standIns } = params
	const read = await readSourceLevels({ sourceQuery, primaryRefs })
	return leaveStandInsOut({ sourceLevels: read, primaryRefs, standIns })
}

/**
 * The levels read for the primaries without what the stand-ins add to them: their id and their tag (unless a real primary
 * of the tag sits there too), and a level that holds nothing else and that no level below hangs from.
 */
function leaveStandInsOut(params: {
	sourceLevels: readonly SourceLevel[]
	primaryRefs: readonly Scl.Ref<Scl.ElementsOf>[]
	standIns: readonly Scl.Ref<Scl.ElementsOf>[]
}): SourceLevel[] {
	const { sourceLevels, primaryRefs, standIns } = params
	if (standIns.length === 0) return [...sourceLevels]
	const standInIds = new Set(standIns.map((standIn) => standIn.id))
	const tagById = new Map(primaryRefs.map((ref) => [ref.id, ref.tagName] as const))
	const kept = sourceLevels.map(function withoutStandIns(level): SourceLevel {
		const primaryIds = level.primaryIds.filter((id) => !standInIds.has(id))
		return {
			...level,
			primaryIds,
			primaryTags: new Set(primaryIds.flatMap((id) => tagById.get(id) ?? [])),
		}
	})
	const hungFrom = new Set(kept.flatMap((level) => level.aboveIds))
	return kept.filter((level) => level.primaryIds.length > 0 || hungFrom.has(level.sourceRef.id))
}

/**
 * Where each function a Bay copy composes from outside the Bay lands: where the row of its level says, else on the anchor
 * (the level the Bay is pasted under), the source level of the Bay itself having no row. Never in the copied Bay, which
 * receives what the Bay holds.
 */
export function landOutsideFunctions(
	params: LandOutsideFunctionsParams,
): ReadonlyMap<string, Scl.Ref<TopologyStructuralTag>> {
	const { functionLandings, outsideFunctionRefs, anchor } = params
	const landed = new Map(functionLandings)
	for (const functionRef of outsideFunctionRefs) {
		if (functionRef.id && !landed.has(functionRef.id)) landed.set(functionRef.id, anchor)
	}
	return landed
}
