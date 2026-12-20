import {
	listRemovalSideEffects,
	reportAsd,
	reportFsd,
	reportIed,
	reportImplementationConflicts,
	reportSsd,
} from './query'
import { linkRetargets } from './query/reference-retargets'
import { reportTargetOf } from './report-target'
import { collectReportWarnings } from './report-warnings'

import { throwDialecteError } from '@dialecte/core'
import { toRef } from '@dialecte/core/helpers'
import { resolveDefinition } from '@dialecte/core/utils'

import { SCL_DIALECTE_CONFIG } from '@/v2019C1/config'
import { editableAttributes } from '@/v2019C1/extensions/lifecycle/constraints'
import {
	assertCopyFits,
	assertNoFunctionLeftOut,
	describeCopy,
	readCopyFunctionRefs,
	reportBayCopy,
	reportIedCopy,
} from '@/v2019C1/extensions/lifecycle/copy'
import { acceptedCollisions, withDecisionPolicy } from '@/v2019C1/extensions/lifecycle/engine'
import { allGroups } from '@/v2019C1/extensions/lifecycle/engine/diff'
import { readDiffPolicy } from '@/v2019C1/extensions/lifecycle/engine/diff-policy'
import { resolvePlaceholderLineages } from '@/v2019C1/extensions/lifecycle/engine/placeholder-lineages'
import { resolveRemovalBase } from '@/v2019C1/extensions/lifecycle/engine/removal-base'
import { assertResolutionShape } from '@/v2019C1/extensions/lifecycle/engine/resolution-shape'
import {
	assertKeepsOffered,
	assertTakeOversOffered,
} from '@/v2019C1/extensions/lifecycle/engine/value-ownership'
import { compareFileIdentity } from '@/v2019C1/extensions/lifecycle/file-identity'
import { resolveEntryScope, ssdScopeOf } from '@/v2019C1/extensions/lifecycle/instance'
import { markChangeOwnership } from '@/v2019C1/extensions/lifecycle/layers/ied/change-ownership'
import { assertInputProposalsOffered } from '@/v2019C1/extensions/lifecycle/layers/ied/input-proposals'
import { listOtherIedImpacts } from '@/v2019C1/extensions/lifecycle/layers/ied/other-ied-impacts'
import {
	assertMappingsCoherent,
	copyCreatesNone,
	createReportPass,
} from '@/v2019C1/extensions/lifecycle/mapping'
import {
	assertRevisionBaseFits,
	scenarioPolicy,
} from '@/v2019C1/extensions/lifecycle/scenario-policy'
import { createGuardReads } from '@/v2019C1/hooks/shared/guard-reads'

import type { Config, Scl } from '@/v2019C1/config'
import type {
	LifecycleReportParams,
	LifecycleScenario,
} from '@/v2019C1/extensions/lifecycle/contract.types'
import type { CopySource } from '@/v2019C1/extensions/lifecycle/copy/copy.types'
import type { BayCopyScope } from '@/v2019C1/extensions/lifecycle/copy/plan-bay-copy.types'
import type { DiffPolicy } from '@/v2019C1/extensions/lifecycle/engine/diff-policy.types'
import type {
	DecisionGroup,
	DiffReport,
	ReportTarget,
} from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { PlaceholderLineages } from '@/v2019C1/extensions/lifecycle/engine/placeholder-lineages.types'
import type { RemovalBase } from '@/v2019C1/extensions/lifecycle/engine/removal-base.types'
import type { ReportPass } from '@/v2019C1/extensions/lifecycle/mapping'
import type { GuardReads } from '@/v2019C1/hooks/shared/guard-reads.types'
import type * as Core from '@dialecte/core'

/**
 * `query.lifecycle.report` answers what instantiating or updating from an FSD / ASD / SSD would
 * change, per instance, and whether a human must decide before it is applied (`needsDecisions`).
 * Read-only: nothing is written. For an IED (`verb: 'ied'`), what placing it in the project for the first time would
 * add, with the type of file the source is (`report.target.fileType`, from its extension).
 *
 * Dispatches on `verb` to the per-layer report and returns a {@link DiffReport} (one
 * {@link ReportInstance} per instance). `report.needsDecisions` tells the consumer the
 * track: `false` = fast (apply headless), `true` = full (resolve decisions first). The
 * consumer never picks the track — dialecte decides it here; `decisionPolicy: 'every-change'` leaves no change a
 * default (see `DecisionPolicy`), a first placement on the full track too.
 *
 * Tags each decision group with its primary's editable attributes (schema-derived)
 * so the UI renders inputs straight from the report without re-deriving them.
 *
 * A fork reads the previous revision of the file it is given (`baseQuery`) once: an element the
 * project holds that the newer revision lacks is listed as removed when the previous revision held
 * it, as the project's own otherwise; `report.revisionBase` says whether it was given.
 *
 * @intent preview what instantiating or updating from an FSD/ASD/SSD would change, diff a project against a newer template, decisions to review before a template update, what placing an IED from an ISD/ICD/IID would add
 */
export async function report(
	query: Core.Query<Config>,
	target: LifecycleReportParams,
): Promise<DiffReport> {
	// what the report lists and names is shared by all it describes: the names it gives to the
	// elements to create are those apply gives them, one after the other
	const pass = createReportPass()
	// a resolution value its field does not take is refused before anything is read: never taken for a default
	assertResolutionShape({ resolution: target.resolution })
	// a copy the report does not offer is refused before anything is read beyond the documents
	const bayCopyScope = await assertCopyFits({ query, target })
	// what the report is made for, read first: a source an IED is not placed from is refused before anything is diffed
	const reportTarget = await reportTargetOf(query, target)
	// a previous revision only a fork reads, under the operation the target decides: refused before anything is diffed
	assertRevisionBaseFits({
		verb: target.verb,
		scenario: reportTarget.scenario,
		baseQuery: target.baseQuery,
	})
	// the operation decided once, there: everything the report reads and lists runs it
	const resolved = { ...target, scenario: reportTarget.scenario } as LifecycleReportParams & {
		scenario: LifecycleScenario
	}
	// what the update holds, read once at its entry; an IED's records it itself, once it knows what it leaves out
	const removalBase = await resolveRemovalBase({
		policy: scenarioPolicy({ scenario: resolved.scenario }),
		sourceQuery: target.sourceQuery,
		baseQuery: target.baseQuery,
		...(target.verb === 'ied'
			? {}
			: { target: query, within: target.ref as Scl.Ref<Scl.ElementsOf> }),
	})
	// the lineages a reference may pair by name on, read once for the whole report
	const placeholderLineages = await resolvePlaceholderLineages(query, {
		referencesByName: target.resolution?.referencesByName,
	})
	// what the resolution tells every diff of the report, read once as well
	// a copy, reading the document it is made in or another one of the project (a template placed from the same document
	// is a placement from a file all the same)
	const copySource: CopySource | undefined =
		resolved.scenario === 'copy'
			? reportTarget.document === reportTarget.source
				? 'same-document'
				: 'other-document'
			: undefined
	const diffPolicy = readDiffPolicy({ resolution: target.resolution, copySource })
	// one set of the guard's reads for the whole report: the IED's diff and the other IEDs' impacts share it
	const guard = createGuardReads(query)
	const report = await reportVerb(query, {
		guard,
		target: resolved,
		pass,
		removalBase,
		placeholderLineages,
		diffPolicy,
		reportTarget,
		copySource,
		bayCopyScope,
	})
	// a value the consumer takes over is one the report keeps: refuse a take-over naming anything else
	assertTakeOversOffered({ instances: report.instances, takeOver: target.resolution?.takeOver })
	// an edit the consumer keeps against the device file's is one the report lists: refuse a keep naming anything else
	assertKeepsOffered({ instances: report.instances, keep: target.resolution?.keep })
	// an input the consumer binds is one the report proposes, to an element it offers for it
	assertInputProposalsOffered({
		instances: report.instances,
		inputProposals: target.resolution?.inputProposals,
	})
	// what the report is made for: apply refuses it for another target
	report.target = reportTarget
	// what a verb told of on its own, then what the report's nodes tell
	// a fork: a reference re-targeted onto what the update adds waits for it; onto nothing it brings, it stays
	// only a fork of the file itself re-targets references (see `compareFileIdentity`)
	const retargetsReferences =
		resolved.scenario === 'fork' &&
		(await compareFileIdentity({ query, otherQuery: target.sourceQuery })).sameFile
	const retargets = retargetsReferences
		? await linkRetargets(query, { report, sourceQuery: target.sourceQuery })
		: { dependsOn: new Map<string, readonly string[]>(), warnings: [] }
	for (const group of allGroups(report)) {
		const added = retargets.dependsOn.get(group.id)
		if (added) group.dependsOn = [...new Set([...group.dependsOn, ...added])]
	}
	const warnings = [
		...(report.warnings ?? []),
		...collectReportWarnings(report),
		...retargets.warnings,
	]
	if (warnings.length > 0) report.warnings = warnings
	const revisionBase = revisionBaseOf(removalBase)
	if (revisionBase) report.revisionBase = revisionBase

	await tagEditableAttributes({ query, sourceQuery: target.sourceQuery, groups: allGroups(report) })
	// a copy: the LNodes it releases, the refusals of its commit, the key a sibling holds where each root lands
	// from another document, an application leaves out none of its functions: refused once the decisions are read
	if (copySource === 'other-document' && (target.verb === 'asd' || target.verb === 'ssd')) {
		const functionRefs = await readCopyFunctionRefs({
			sourceQuery: target.sourceQuery,
			ref: target.ref,
			bayCopyScope,
		})
		assertNoFunctionLeftOut({
			functionRefs,
			report,
			decisions: target.resolution?.decisions,
			operation: `lifecycle (${target.verb}, copy)`,
		})
	}
	if (copySource && (target.verb === 'fsd' || target.verb === 'asd' || target.verb === 'ssd')) {
		const copied = await describeCopy(query, { target, report, copySource, bayCopyScope })
		report.unbinds = copied.unbinds
		report.refusals = copied.refusals
		for (const group of allGroups(report)) {
			const keyTaken = copied.keysTaken.get(group.id)
			if (keyTaken) group.keyTaken = keyTaken
		}
		// listed with the copied root's instance: decided once for the whole copy
		const [rootInstance] = report.instances
		if (rootInstance) rootInstance.groups.push(...copied.referenceGroups)
		// what the copy judges is told by its groups and its dropped references: not also as a reference left outside
		for (const instance of report.instances) {
			instance.referencesNotPlaced = instance.referencesNotPlaced?.filter(
				(outside) => !outside.reference.id || !copied.judgedReferences.has(outside.reference.id),
			)
		}
		if (report.warnings) {
			report.warnings = report.warnings.filter(
				(warning) =>
					warning.code !== 'reference-not-placed' ||
					!warning.reference.id ||
					!copied.judgedReferences.has(warning.reference.id),
			)
		}
		// what it drops with no choice (read from another document): told
		if (copied.droppedReferences.length > 0) {
			report.warnings = [...(report.warnings ?? []), ...copied.droppedReferences]
		}
	}

	// what a removal makes the delete hooks do outside it, read before anything is decided
	await listRemovalSideEffects(query, { groups: allGroups(report) })
	const otherIedImpacts = await listOtherIedImpacts(query, {
		report,
		verb: target.verb,
		guard,
	})
	if (otherIedImpacts.length > 0) {
		report.otherIedImpacts = otherIedImpacts
		report.needsDecisions = true
	}
	// who owns each change of an IED update, once its groups and what they reach are listed: information only
	// (a copy is the project's own: nothing of it is someone's)
	if (target.verb === 'ied' && !copySource) {
		await markChangeOwnership(query, {
			report,
			sourceQuery: target.sourceQuery,
			fileType: reportTarget.fileType,
		})
		// the LNodes the update leaves short of what they specify, the binding kept, and the system engineering it
		// loses: information only
		const implementationConflicts = await reportImplementationConflicts(query, {
			report,
			sourceQuery: target.sourceQuery,
		})
		if (implementationConflicts) report.implementationConflicts = implementationConflicts
	}

	// what a copy never creates is not offered as a creation: the mapping objects themselves say so, the instance's
	// and the report's list being the same ones (the apply writes `appliedRef` on them)
	for (const instance of report.instances) {
		for (const mapping of instance.mappings) {
			if (
				copyCreatesNone({
					scenario: target.scenario,
					verb: target.verb,
					mapping,
					creatableRoleIds: bayCopyScope?.applicationRoleIds,
				})
			) {
				mapping.canCreate = false
			}
		}
	}

	// a mapping nothing is decided for is the consumer's to choose before anything is written
	if (report.mappings.some((mapping) => !mapping.mapping)) report.needsDecisions = true
	// an addition colliding on a key nothing can change cannot be written as it is suggested
	if (acceptedCollisions({ groups: allGroups(report), decisions: new Map() }).length > 0) {
		report.needsDecisions = true
	}

	// the report was derived from the consumer's mapping choices: refuse the ones it cannot honour
	const decisionMappings = target.resolution?.mappings
	if (decisionMappings)
		assertMappingsCoherent({ reportMappings: report.mappings, decisionMappings })

	// how its changes are decided, once every group is listed: the report says which policy it ran
	return withDecisionPolicy({ report, decisionPolicy: target.decisionPolicy })
}

/**
 * The per-layer report of the target's verb. Each verb has its arm: a verb added to the contract
 * without one does not compile.
 */
async function reportVerb(
	query: Core.Query<Config>,
	params: {
		/** The target with the operation its report target decided. */
		target: LifecycleReportParams & { scenario: LifecycleScenario }
		pass: ReportPass
		removalBase: RemovalBase
		placeholderLineages: PlaceholderLineages
		diffPolicy: DiffPolicy
		reportTarget: ReportTarget
		guard: GuardReads
		copySource: CopySource | undefined
		/** What the copy of a Bay is made of, read once by the fit check. */
		bayCopyScope: BayCopyScope | undefined
	},
): Promise<DiffReport> {
	const { target } = params
	// what every verb's report reads alike
	const shared = {
		pass: params.pass,
		sourceQuery: target.sourceQuery,
		scenario: target.scenario,
		decisionMappings: target.resolution?.mappings,
		diffPolicy: params.diffPolicy,
		placeholderLineages: params.placeholderLineages,
		removalBase: params.removalBase,
	}
	// started above the level a function or an application was made for, it lands on the level its template says; a
	// copy lands under the anchor itself
	const resolvePlacement =
		scenarioPolicy({ scenario: target.scenario }).placement === 'template-levels'
	switch (target.verb) {
		case 'fsd': {
			// resolved, and refused, before the verb reads anything further
			const entry = await resolveEntryScope(query, {
				verb: 'fsd',
				sourceQuery: target.sourceQuery,
				ref: target.ref,
				anchor: target.anchor,
				targetInstance: target.targetInstance,
				scenario: target.scenario,
				operation: 'report',
			})
			return reportFsd(query, {
				...shared,
				functionRef: target.ref,
				targetParent: target.anchor,
				...entry,
				resolvePlacement,
			})
		}
		case 'ssd': {
			// a copy of a Bay is its own pass: no template scope to resolve
			if (target.scenario === 'copy') {
				if (!params.bayCopyScope) throw new Error('report (ssd, copy): the fit check read no Bay')
				return reportBayCopy(query, {
					sourceQuery: target.sourceQuery,
					scope: params.bayCopyScope,
					anchor: target.anchor,
					decisionMappings: shared.decisionMappings,
					pass: shared.pass,
					removalBase: shared.removalBase,
					diffPolicy: shared.diffPolicy,
					placeholderLineages: shared.placeholderLineages,
				})
			}
			// resolved, and refused, before the verb reads anything further
			const entry = await resolveEntryScope(query, {
				verb: 'ssd',
				sourceQuery: target.sourceQuery,
				ref: target.ref,
				anchor: target.anchor,
				targetInstance: target.targetInstance,
				scenario: target.scenario,
				operation: 'report',
			})
			return reportSsd(query, {
				...shared,
				scopeRef: target.ref,
				targetParent: target.anchor,
				templateScope: ssdScopeOf({ scope: entry.scope }),
				scopeCache: entry.scopeCache,
				evidence: entry.evidence,
				carriesIeds: true,
				collisions: target.collisions,
			})
		}
		case 'asd': {
			// resolved, and refused, before the verb reads anything further
			const entry = await resolveEntryScope(query, {
				verb: 'asd',
				sourceQuery: target.sourceQuery,
				ref: target.ref,
				anchor: target.anchor,
				targetInstance: target.targetInstance,
				scenario: target.scenario,
				operation: 'report',
			})
			return reportAsd(query, {
				...shared,
				applicationRef: target.ref,
				...entry,
				anchor: target.anchor,
				resolvePlacement,
				sharedFunctions: target.resolution?.sharedFunctions,
			})
		}
		case 'ied':
			if (params.copySource) {
				return reportIedCopy(query, {
					sourceQuery: target.sourceQuery,
					copySource: params.copySource,
					iedRef: target.ref,
					anchor: target.anchor,
					diffPolicy: params.diffPolicy,
					placeholderLineages: params.placeholderLineages,
					collisions: target.collisions,
				})
			}
			return reportIed(query, {
				...shared,
				iedRef: target.ref,
				anchor: target.anchor,
				fileType: params.reportTarget.fileType,
				targetInstance: target.targetInstance,
				collisions: target.collisions,
				connectionLandings: target.connectionLandings,
				leftOut: target.leftOut,
				guard: params.guard,
			})
	}
}

/** What a fork's report says of its previous revision: given, or not. Nothing for another scenario. */
function revisionBaseOf(removalBase: RemovalBase): DiffReport['revisionBase'] {
	switch (removalBase.kind) {
		case 'revision':
			return 'given'
		case 'no-revision':
			return 'absent'
		case 'none':
		case 'lineage':
		case 'template-base':
			// the "compared with" line of a template base is the review's (see `DiffReport.revisionBase`)
			return undefined
		default:
			return throwDialecteError('ASSERTION_FAILED', {
				detail: `report: unhandled removal base ${String(removalBase satisfies never)}`,
			})
	}
}

/**
 * Tag each group with its primary's editable attributes, as the primary's definition says where it sits (a type it
 * names with xsi:type included): the project's element when it has one, the template's otherwise. The records are read
 * once per document, their definitions resolved from them.
 */
async function tagEditableAttributes(params: {
	query: Core.Query<Config>
	sourceQuery: Core.Query<Config>
	groups: readonly DecisionGroup[]
}): Promise<void> {
	const { query, sourceQuery, groups } = params
	const instanceRefs = groups.flatMap((group) =>
		group.primary.instanceRef ? [toRef(group.primary.instanceRef) as Scl.Ref<Scl.ElementsOf>] : [],
	)
	const sourceRefs = groups.flatMap((group) =>
		!group.primary.instanceRef && group.primary.sourceRef
			? [toRef(group.primary.sourceRef) as Scl.Ref<Scl.ElementsOf>]
			: [],
	)
	const instanceRecords = await query.any.getRecords(instanceRefs)
	const sourceRecords = await sourceQuery.any.getRecords(sourceRefs)
	const records = new Map(
		[...instanceRecords, ...sourceRecords].flatMap((record) =>
			record ? [[record.id, record]] : [],
		),
	)
	for (const group of groups) {
		const { instanceRef, sourceRef, tagName } = group.primary
		const record = records.get((instanceRef ?? sourceRef)?.id ?? '')
		const definition = record
			? resolveDefinition({ dialecteConfig: SCL_DIALECTE_CONFIG, record })
			: undefined
		group.editableAttributes = editableAttributes(tagName, definition?.attributes.sequence)
	}
}
