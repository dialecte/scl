import { copyMappingScope } from './copy-mapping-scope'
import { describeIedCopies } from './describe-ied-copy'
import { reportIedCopyInstance } from './report-ied-copy'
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
import type {
	DiffReport,
	ReportInstance,
	ReportWarning,
} from '@/v2019C1/extensions/lifecycle/engine/diff.types'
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
	// the IEDs that travel with the Bay: one group each, what the set keeps naming outside it decided once
	const iedWarnings: ReportWarning[] = []
	if (scope.copiedIeds.length > 0) {
		const root = await query.getRoot()
		const sclRef = { tagName: 'SCL', id: root.id } as Scl.Ref<'SCL'>
		const refs = scope.copiedIeds.map(({ ref }) => ref)
		const descriptions = await describeIedCopies(query, {
			sourceQuery,
			copySource: diffPolicy.copySource ?? 'same-document',
			refs,
			anchor: sclRef,
			diffPolicy,
			placeholderLineages,
		})
		for (const [at, iedRef] of refs.entries()) {
			const iedInstance = await reportIedCopyInstance(query, {
				sourceQuery,
				copySource: diffPolicy.copySource ?? 'same-document',
				iedRef,
				anchor: sclRef,
				diffPolicy,
				placeholderLineages,
				collisions: undefined,
				description: descriptions[at],
			})
			instances.push(iedInstance)
			iedWarnings.push(...descriptions[at].warnings)
		}
	}
	const report = assembleReport({ instances, templateRoots: [] })
	if (iedWarnings.length > 0) report.warnings = [...(report.warnings ?? []), ...iedWarnings]
	// a level nothing is decided for is the consumer's to choose before anything is written
	if (landing.levels.some((level) => level.undecided)) report.needsDecisions = true
	return report
}
