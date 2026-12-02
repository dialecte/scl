import { withoutLeftOut } from './prune-left-out'
import { buildReportInstance } from './report-instance'
import { reportSsd } from './report-ssd'

import { toRef } from '@dialecte/core/helpers'

import { withBasePairing } from '@/v2019C1/extensions/lifecycle/engine/base-pairing'
import { assembleReport, diff } from '@/v2019C1/extensions/lifecycle/engine/diff'
import { withUpdateHolds } from '@/v2019C1/extensions/lifecycle/engine/reference-retargets'
import { specificationRemovalBase } from '@/v2019C1/extensions/lifecycle/engine/removal-base'
import {
	describeCarriedIedPlacement,
	withCompanion,
} from '@/v2019C1/extensions/lifecycle/layers/ied/carried-ied-placement'
import { readFileCommunications } from '@/v2019C1/extensions/lifecycle/layers/ied/file-communication'
import { withNameClaim } from '@/v2019C1/extensions/lifecycle/layers/ied/ied-name-collision'
import { planIedOwnership } from '@/v2019C1/extensions/lifecycle/layers/ied/ied-ownership'
import { readInstanceRedirects } from '@/v2019C1/extensions/lifecycle/layers/ied/instance-redirects'
import { linkSpecificationBindings } from '@/v2019C1/extensions/lifecycle/layers/ied/link-specification-bindings'
import { markOtherIedBindings } from '@/v2019C1/extensions/lifecycle/layers/ied/mark-other-ied-bindings'
import { describeIedCommunication } from '@/v2019C1/extensions/lifecycle/layers/ied/place-ied-communication'
import { planPlacementReferences } from '@/v2019C1/extensions/lifecycle/layers/ied/placement-references'
import { readProcessSectionWarning } from '@/v2019C1/extensions/lifecycle/layers/ied/process-section-warning'
import { readIedSpecification } from '@/v2019C1/extensions/lifecycle/layers/ied/read-ied-specification'
import {
	readSystemRenumbering,
	withSystemRenumbering,
} from '@/v2019C1/extensions/lifecycle/layers/ied/renumber-system-elements'
import { resolveIedScenario } from '@/v2019C1/extensions/lifecycle/layers/ied/resolve-ied-instance'
import { scenarioPolicy } from '@/v2019C1/extensions/lifecycle/scenario-policy'

import type {
	ReportFileCommunicationParams,
	ReportIedParams,
	ReportIedInstanceParams,
	ReportIedUpdateParams,
	ReportSpecificationUpdateParams,
	WithSpecificationParams,
} from './report-ied.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { LifecycleScenario } from '@/v2019C1/extensions/lifecycle/contract.types'
import type {
	DiffReport,
	ReportInstance,
	ReportWarning,
} from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type * as Core from '@dialecte/core'

/**
 * Report (read-only) what placing an IED of a source file in the project would add, or what a newer revision of its
 * template changes in the IED of the project placed from it (`scenario: 'template'`, the default): the one
 * `targetInstance` names, required when the project holds several (`TARGET_INSTANCE_REQUIRED`, see
 * `resolveIedScenario`); or, as a fork on an open ISD, what another version of the same file changes in its IED, its
 * Communication and its specification (`targetInstance` not read). An ICD's IED updates the IED placed from an earlier
 * version of it: by lineage, else, the file carrying no uuids, the IED `targetInstance` names, its elements paired by
 * their keys (`ReportInstance.correlation`).
 *
 * A first placement: one instance with no root in the project, every element of the IED added, on the fast track
 * (`needsDecisions: false`), and what its Communication part adds to the project's (its access points' `ConnectedAP`s,
 * a subnetwork the project lacks) as companions of the IED's group, as `apply` writes them. An IED name the project
 * already holds does not change the track, unless the placement refuses a taken name (`collisions: 'refuse'`, the
 * default of a fork): its group then waits for a name (`requiresDecision: 'name-taken'`, `needsName`) and the report
 * needs decisions. A file other than an ISD holding a process part warns `process-section-not-placed`. The IED of an
 * IID is listed as the apply writes it: what its reference cut leaves out has no node, and the cut (an input or output
 * cut or kept bound to an IED the project holds, a receiver or report client left out, an entry or a supervision naming
 * an IED the project does not hold) and the ownership the project takes over (`ied-ownership-taken`) are in its warnings. The specification an ISD carries beside its IED (a substation section) is
 * reported as `report.ssd` reports a first placement of a substation scope, its instances after the IED's. An update
 * reports the IED's specification with it, as `report.ssd` reports an update of a substation scope.
 *
 * An instance file (an ISD instance, an IID) placed other than as a fork, a fork finding the IED in the project or a fork whose IED or
 * specification the project holds an element of by its uuid, is refused with `OPTION_NOT_AVAILABLE` (see
 * `resolveIedScenario`).
 */
export async function reportIed(
	query: Core.Query<Config>,
	params: ReportIedParams,
): Promise<DiffReport> {
	const { sourceQuery, iedRef, scenario = 'template', fileType } = params
	// the decision `query.lifecycle.scenarioOf` reads too: the IED updated, or a placement offered
	const { instance, correlation } = await resolveIedScenario(query, {
		sourceQuery,
		iedRef,
		scenario,
		fileType,
		targetInstance: params.targetInstance,
		operation: 'report (ied)',
	})
	if (instance)
		return reportIedUpdate(query, {
			...params,
			instance,
			correlation,
			policy: scenarioPolicy({ scenario }),
		})
	return reportIedPlacement(query, { ...params, scenario })
}

/**
 * Report the first placement of the IED of a source file, with the specification an ISD carries beside it: see
 * `reportIed`.
 */
async function reportIedPlacement(
	query: Core.Query<Config>,
	params: ReportIedParams & { scenario: LifecycleScenario },
): Promise<DiffReport> {
	const { sourceQuery, iedRef, scenario, fileType } = params
	// what of its references and ownership the project does not take: what the apply leaves out is not listed
	const placing = { sourceQuery, iedRef, fileType, destinationQuery: query }
	const cut = await planPlacementReferences(placing)
	const ownership = await planIedOwnership(placing)
	const placement = await describeCarriedIedPlacement(query, {
		sourceQuery,
		iedRef,
		anchor: params.anchor,
		matchKey: scenarioPolicy({ scenario }).matchKey,
		diffPolicy: params.diffPolicy,
		placeholderLineages: params.placeholderLineages,
	})
	const built = await buildReportInstance(query, {
		instanceDiff: withoutLeftOut({ instanceDiff: placement, leaveOut: cut?.leaveOut }),
		instance: undefined,
		sourceQuery,
		sourceRef: iedRef,
	})
	// a name the project holds waits for one when the placement asks for it
	const reportInstance = await withNameClaim(query, {
		reportInstance: built,
		sourceQuery,
		iedRef,
		anchor: params.anchor,
		collisions: params.collisions,
		placementIdentity: scenarioPolicy({ scenario }).placementIdentity,
	})
	// an ISD carries the specification of its IED; another file's process part is no part of the placement
	if (fileType !== 'ISD') {
		const report = assembleReport({ instances: [reportInstance], templateRoots: [reportInstance] })
		const warning = await readProcessSectionWarning(sourceQuery, { fileType })
		const warnings: ReportWarning[] = [
			...(report.warnings ?? []),
			...(warning ? [warning] : []),
			...(cut?.warnings ?? []),
			...(ownership ? [ownership.warning] : []),
		]
		return withNameDecision(warnings.length > 0 ? { ...report, warnings } : report)
	}
	// the specification beside the IED: a first placement, whatever a placement made earlier left in the project
	const specification = await reportSsd(query, {
		sourceQuery,
		targetParent: params.anchor,
		scenario: specificationScenario(scenario),
		decisionMappings: params.decisionMappings,
		pass: params.pass,
		diffPolicy: params.diffPolicy,
		placeholderLineages: params.placeholderLineages,
	})
	return withNameDecision(
		withSpecification({ reportInstance, communicationInstances: [], specification }),
	)
}

/** A first placement waiting for a name is no longer on the fast track: the consumer decides it. */
function withNameDecision(report: DiffReport): DiffReport {
	const waits = report.instances.some((instance) =>
		instance.groups.some((group) => group.requiresDecision === 'name-taken'),
	)
	return waits ? { ...report, needsDecisions: true } : report
}

/**
 * One report of the IED and the specification beside it: the IED's instance first, the specification's after it, the
 * decisions the specification needs, the units it acts on and what it told of said for the whole.
 */
function withSpecification(params: WithSpecificationParams): DiffReport {
	const { reportInstance, communicationInstances, specification } = params
	const report = assembleReport({
		instances: [reportInstance, ...communicationInstances, ...specification.instances],
		templateRoots: [reportInstance, ...communicationInstances],
	})
	if (specification.needsDecisions) report.needsDecisions = true
	if (specification.scopeUnits) report.scopeUnits = specification.scopeUnits
	if (specification.warnings) report.warnings = specification.warnings
	return report
}

/**
 * Report what a newer revision of its template changes in the IED of the project it was placed from: the IED's own
 * tree diffed with the template's (a logical node gained or dropped, a type changed, a value the project keeps), and what
 * the template's Communication part adds for it, as companions of the IED's group; then what it changes in the
 * specification beside the IED (see `reportSpecificationUpdate`), its instances after the IED's, an `LNode` it gains
 * depending on the logical node the IED gains for it.
 */
async function reportIedUpdate(
	query: Core.Query<Config>,
	params: ReportIedUpdateParams,
): Promise<DiffReport> {
	const { sourceQuery, instance, policy } = params
	const { matchKey } = policy
	// the specification beside the IED, read once: what of it the update leaves out is not what it holds
	const iedSpecification = await readIedSpecification(query, {
		sourceQuery,
		fileType: params.fileType,
		iedRef: toRef(instance) as Scl.Ref<'IED'>,
		matchKey,
	})
	// what the update holds, read once: a fork of the file itself records its re-target scope
	const held = await withUpdateHolds({
		removalBase: params.removalBase,
		sourceQuery,
		target: query,
		leftOut: iedSpecification?.scope.leftOut,
	})
	// given the version the IED was placed from, the project, that version and the newer one are paired, once
	const removalBase = await withBasePairing(query, {
		removalBase: held,
		sourceQuery,
		sourceIedRef: params.iedRef,
		instanceRef: toRef(instance) as Scl.Ref<'IED'>,
	})
	// a fork on an open ISD: the Communication is the file's own, reported as an instance of its own
	const fileCommunications = await readFileCommunications(query, {
		sourceQuery,
		anchor: params.anchor,
		policy,
	})
	const reportInstance = await reportIedInstance(query, {
		...params,
		removalBase,
		fileCommunications,
	})
	const communicationInstances = fileCommunications
		? [
				await reportFileCommunication(query, {
					...params,
					removalBase,
					communications: fileCommunications,
				}),
			]
		: []
	// the specification beside the IED is not paired with the base: the lineage tells what it loses
	const specification = await reportSpecificationUpdate(query, {
		...params,
		removalBase: specificationRemovalBase(held),
		specification: iedSpecification,
	})
	if (!specification) {
		return assembleReport({
			instances: [reportInstance, ...communicationInstances],
			templateRoots: [reportInstance, ...communicationInstances],
		})
	}
	// an LNode the specification gains goes with the logical node the IED gains for it
	await linkSpecificationBindings(sourceQuery, {
		iedGroups: reportInstance.groups,
		specificationGroups: specification.instances.flatMap((instance) => instance.groups),
	})
	return withSpecification({ reportInstance, communicationInstances, specification })
}

/**
 * The report instance of the IED an update changes: its tree diffed with the source's (the root held when the update
 * starts from it), with what the source's Communication part adds for it as companions of the IED's group (not for a
 * fork's own Communication), and how the IED was found.
 */
async function reportIedInstance(
	query: Core.Query<Config>,
	params: ReportIedInstanceParams,
): Promise<ReportInstance> {
	const { sourceQuery, iedRef, instance, policy, correlation, removalBase, fileCommunications } =
		params
	const { matchKey, namesFollow } = policy
	const iedDiff = await diff({
		sourceQuery,
		targetQuery: query,
		sourceRootRef: iedRef,
		instanceRootRef: instance,
		matchKey,
		namesFollow,
		removalBase,
		diffPolicy: params.diffPolicy,
		placeholderLineages: params.placeholderLineages,
		// an IED the update starts from is the source IED's counterpart by decision
		pinnedRoot: correlation === 'started-from',
	})
	// a connection of an access point the IED holds is the project's, as its lineage or the walk's key pass pairs it: the
	// template's lands on it (read only when the IED's connections are described, not for a fork's own Communication)
	const redirectMappings = fileCommunications
		? []
		: await readInstanceRedirects(query, { instance, matchKey, keyPairings: iedDiff.keyPairings })
	const communication = fileCommunications
		? undefined
		: await describeIedCommunication(query, {
				sourceQuery,
				iedRef,
				anchor: params.anchor,
				matchKey,
				diffPolicy: params.diffPolicy,
				placeholderLineages: params.placeholderLineages,
				redirectMappings,
			})
	const instanceDiff = withCompanion({ instanceDiff: iedDiff, iedRef, companion: communication })
	const built = await buildReportInstance(query, {
		instanceDiff,
		instance,
		sourceQuery,
		sourceRef: iedRef,
	})
	// how the IED was found: a started-from IED's key pairings are told once, as one warning; a logical node the system
	// tool made gives way to the device file's of its key, renumbered in that node's group
	const found = correlation ? { ...built, correlation } : built
	// given a base the walk adds what the base does not pair, so a logical node the project made gives way in either case
	if (correlation !== 'started-from' && removalBase.kind !== 'template-base') return found
	const renumberings = await readSystemRenumbering(query, {
		sourceQuery,
		iedRef,
		instanceRef: toRef(instance) as Scl.Ref<'IED'>,
		matchKey,
	})
	const reportInstance = withSystemRenumbering({ reportInstance: found, renumberings })
	return reportInstance
}

/**
 * The Communication of the open ISD compared with the other version's, as an instance of its own: paired by uuid, names
 * and values following the other version, an element only in the open ISD its own (`target-only`, kept by default).
 */
async function reportFileCommunication(
	query: Core.Query<Config>,
	params: ReportFileCommunicationParams,
): Promise<ReportInstance> {
	const { sourceQuery, communications, policy } = params
	const instanceDiff = await diff({
		sourceQuery,
		targetQuery: query,
		sourceRootRef: communications.source,
		instanceRootRef: communications.target,
		matchKey: policy.matchKey,
		namesFollow: policy.namesFollow,
		removalBase: params.removalBase,
		diffPolicy: params.diffPolicy,
		placeholderLineages: params.placeholderLineages,
	})
	return buildReportInstance(query, {
		instanceDiff,
		instance: communications.target,
		sourceQuery,
		sourceRef: communications.source,
	})
}

/**
 * What a newer revision of a template ISD changes in the specification the placement of the IED put in the project, as
 * `report.ssd` reports an update of a substation scope, scoped to the IED's specification (see
 * `resolveSpecificationInstance`): another placement's on the same level is not reported. The project holding none of
 * it, it is reported as a first placement, as `reportIedPlacement` reports it. `undefined` for another file, or an ISD
 * carrying no specification.
 */
async function reportSpecificationUpdate(
	query: Core.Query<Config>,
	params: ReportSpecificationUpdateParams,
): Promise<DiffReport | undefined> {
	const { sourceQuery, specification } = params
	if (!specification) return undefined
	const shared = {
		sourceQuery,
		targetParent: params.anchor,
		decisionMappings: params.decisionMappings,
		pass: params.pass,
		removalBase: params.removalBase,
		diffPolicy: params.diffPolicy,
		placeholderLineages: params.placeholderLineages,
	}
	const specificationInstance = specification.instance
	// the project holds none of it: a first placement, a fork keeping the file's identity
	if (!specificationInstance) {
		return reportSsd(query, {
			...shared,
			scenario: specificationScenario(params.scenario ?? 'template'),
		})
	}
	const report = await reportSsd(query, {
		...shared,
		scenario: params.scenario === 'fork' ? 'fork' : 'template',
		targetInstance: specificationInstance.frames,
		primaryTargets: specificationInstance.primaries,
		leftOut: specification.scope.leftOut,
		gainedIn: specificationInstance.gainedIn,
	})
	// a removal taking away the binding the project gave another IED waits for a decision
	markOtherIedBindings({
		groups: report.instances.flatMap((reportInstance) => reportInstance.groups),
		unbinding: specificationInstance.unbinding,
	})
	// what of the specification is not told apart is not updated: the report says so
	const unresolved = specificationInstance.unresolved.map((source): ReportWarning => ({
		code: 'specification-instance-unresolved',
		source,
	}))
	if (unresolved.length > 0) report.warnings = [...(report.warnings ?? []), ...unresolved]
	return report
}

/** The scenario the specification is placed with: a fork keeps the file's identity, any other places a new instance. */
function specificationScenario(scenario: LifecycleScenario): LifecycleScenario {
	return scenario === 'fork' ? 'fork' : 'instantiate'
}
