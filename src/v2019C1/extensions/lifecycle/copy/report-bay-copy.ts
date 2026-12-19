import { copyMappingScope } from './copy-mapping-scope'
import { resolveSourceLanding } from './resolve-copy-landing'

import { assembleReport } from '@/v2019C1/extensions/lifecycle/engine/diff'
import {
	describePlacementMappings,
	readTemplateLevels,
} from '@/v2019C1/extensions/lifecycle/layers/topology'
import { reportFunction } from '@/v2019C1/extensions/lifecycle/report/query/report-function'
import { buildReportInstance } from '@/v2019C1/extensions/lifecycle/report/query/report-instance'
import { scenarioPolicy } from '@/v2019C1/extensions/lifecycle/scenario-policy'

import type { ReportBayCopyParams } from './report-bay-copy.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { TopologyStructuralTag } from '@/v2019C1/constants'
import type { DiffReport, ReportInstance } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type * as Core from '@dialecte/core'

/**
 * Report (read-only) what copying a Bay adds to the project: the Bay as one added group under the anchor, what it holds
 * inside it, one group per function its Applications compose outside it at the level its row lands it, the rows of those
 * levels and the shared rows its functions are classified by. The copy is no placement of a template: no row for the Bay
 * or the level it sits on, no template instance.
 */
export async function reportBayCopy(
	query: Core.Query<Config>,
	params: ReportBayCopyParams,
): Promise<DiffReport> {
	const { sourceQuery, scope, anchor, pass, removalBase, diffPolicy, placeholderLineages } = params
	const { bayRef, outsideFunctionRefs } = scope
	const policy = scenarioPolicy({ scenario: 'copy' })
	const landing = await resolveSourceLanding({
		reader: query,
		sourceQuery,
		primaryRefs: [bayRef, ...outsideFunctionRefs],
		standIns: [bayRef],
		anchor: anchor as Scl.Ref<TopologyStructuralTag>,
		decisionMappings: params.decisionMappings,
	})
	const templateLevels = await readTemplateLevels(sourceQuery)
	// a copy inside one document reuses as its own a shared element held by a level it lands inside
	const copy =
		diffPolicy.copySource === 'same-document'
			? copyMappingScope({
					rootIds: [bayRef.id, ...outsideFunctionRefs.map((ref) => ref.id)],
					anchor,
					functionLandings: landing.functionLandings,
				})
			: undefined
	const copyPolicy = copy ? { ...diffPolicy, copy } : diffPolicy
	// the Functions the Bay holds carry the categories and roles classifying them, listed with the Bay; the categories and roles
	// the Bay holds are written with it: the references they hold name no row
	const instances: ReportInstance[] = []
	for (const rootRef of [bayRef, ...outsideFunctionRefs]) {
		const placedUnder =
			rootRef.id === bayRef.id ? anchor : (landing.functionLandings.get(rootRef.id) ?? anchor)
		const instanceDiff = await reportFunction(query, {
			sourceQuery,
			// the Bay is reported as a root like a function (`carriedBy` names the functions it holds); the diff reads only its tag-agnostic shape
			functionRef: rootRef as never,
			instance: undefined,
			matchKey: policy.matchKey,
			decisionMappings: params.decisionMappings,
			anchor: placedUnder,
			pass,
			removalBase,
			diffPolicy: copyPolicy,
			placeholderLineages,
			namesFollow: policy.namesFollow,
			templateLevels,
			joinsRoles: true,
			carriedBy: rootRef.id === bayRef.id ? scope.heldFunctionRefs : undefined,
			notCarried: scope.writtenWithBayIds,
		})
		const reportInstance = await buildReportInstance(query, {
			instanceDiff,
			instance: undefined,
			sourceQuery,
			sourceRef: rootRef,
		})
		instances.push(reportInstance)
	}
	// the rows of the levels the outside functions sit on are listed first, the shared elements follow
	const [first] = instances
	if (first) {
		first.mappings = [
			...(await describePlacementMappings(query, { levels: landing.levels })),
			...first.mappings,
		]
	}
	const report = assembleReport({ instances, templateRoots: [] })
	// a level nothing is decided for is the consumer's to choose before anything is written
	if (landing.levels.some((level) => level.undecided)) report.needsDecisions = true
	return report
}
