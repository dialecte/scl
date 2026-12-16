import { reconcileIedSpecification } from './ied-specification'

import { throwDialecteError } from '@dialecte/core'
import { toRef } from '@dialecte/core/helpers'

import { SCL_ERRORS } from '@/v2019C1/errors'
import { assertReportTarget } from '@/v2019C1/extensions/lifecycle/apply/assert-report-fits'
import { finalizeClonedIdentity } from '@/v2019C1/extensions/lifecycle/cross-cutting/finalize-cloned-identity'
import { withBasePairing } from '@/v2019C1/extensions/lifecycle/engine/base-pairing'
import { contribute } from '@/v2019C1/extensions/lifecycle/engine/contribute'
import {
	annotateInstance,
	sourceToTargetMap,
} from '@/v2019C1/extensions/lifecycle/engine/correlate'
import {
	acceptedRefIds,
	assertDecisionsCoherent,
	assertRequiredDecisionsTaken,
	collisionOverrides,
	firstTimeGroups,
	followsSource,
	groupsForInstance,
	leftOutRefIds,
	reportInstanceById,
} from '@/v2019C1/extensions/lifecycle/engine/decide'
import { allGroups } from '@/v2019C1/extensions/lifecycle/engine/diff'
import { undecidedEditIds } from '@/v2019C1/extensions/lifecycle/engine/not-permitted'
import { projectFileUuidReader } from '@/v2019C1/extensions/lifecycle/engine/project-file-entries'
import { reconcile } from '@/v2019C1/extensions/lifecycle/engine/reconcile'
import { withUpdateHolds } from '@/v2019C1/extensions/lifecycle/engine/reference-retargets'
import {
	resolveRemovalBase,
	specificationRemovalBase,
} from '@/v2019C1/extensions/lifecycle/engine/removal-base'
import { repointAddedReferences } from '@/v2019C1/extensions/lifecycle/engine/repoint-added-references'
import { checkTemplateBase } from '@/v2019C1/extensions/lifecycle/engine/template-base-check'
import { readEditViews } from '@/v2019C1/extensions/lifecycle/engine/value-ownership'
import { ied as instantiateIed } from '@/v2019C1/extensions/lifecycle/instantiate/transaction'
import { bindConnections } from '@/v2019C1/extensions/lifecycle/layers/ied/bind-connections'
import {
	readFileCommunicationRedirects,
	readFileCommunications,
} from '@/v2019C1/extensions/lifecycle/layers/ied/file-communication'
import { followSourceIedName } from '@/v2019C1/extensions/lifecycle/layers/ied/follow-source-ied-name'
import { readInstanceRedirects } from '@/v2019C1/extensions/lifecycle/layers/ied/instance-redirects'
import {
	clearLostSubscriptions,
	readSubscriptionsTo,
} from '@/v2019C1/extensions/lifecycle/layers/ied/other-ied-impacts'
import {
	assertConnectionLandings,
	placeIedCommunication,
	readCommunicationOf,
	readSourceSubNetworks,
} from '@/v2019C1/extensions/lifecycle/layers/ied/place-ied-communication'
import {
	CONNECTION_VALUE_TAGS,
	CONTRIBUTED_CHILDREN,
} from '@/v2019C1/extensions/lifecycle/layers/ied/place-ied-communication.constants'
import { readIedSpecification } from '@/v2019C1/extensions/lifecycle/layers/ied/read-ied-specification'
import { readUpdateConnections } from '@/v2019C1/extensions/lifecycle/layers/ied/read-update-connections'
import {
	readSystemRenumbering,
	writeSystemRenumbering,
} from '@/v2019C1/extensions/lifecycle/layers/ied/renumber-system-elements'
import {
	resolveIedScenario,
	startsFromNamedIed,
} from '@/v2019C1/extensions/lifecycle/layers/ied/resolve-ied-instance'
import { reportTargetOf } from '@/v2019C1/extensions/lifecycle/report/report-target'
import {
	assertRevisionBaseFits,
	scenarioPolicy,
} from '@/v2019C1/extensions/lifecycle/scenario-policy'
import { writeProvenance } from '@/v2019C1/extensions/reference/transaction'
import { createGuardReads } from '@/v2019C1/hooks/shared/guard-reads'

import type {
	ConnectAccessPointsParams,
	GiveWayParams,
	ReconcileFileCommunicationParams,
	AssertNoUndecidedParams,
	ReconcileIedParams,
	ReconcileIedTreeParams,
	SettleRevisionParams,
	UpdateIedParams,
} from './ied.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { AppliedInstance } from '@/v2019C1/extensions/lifecycle/apply/apply.types'
import type { LifecycleTarget } from '@/v2019C1/extensions/lifecycle/contract.types'
import type { ContributeResult } from '@/v2019C1/extensions/lifecycle/engine/contribute.types'
import type { DecisionGroup, DecisionMap } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { ReconcileResult } from '@/v2019C1/extensions/lifecycle/engine/reconcile.types'
import type { EditViews } from '@/v2019C1/extensions/lifecycle/engine/value-ownership.types'
import type { UpdateConnectionKind } from '@/v2019C1/extensions/lifecycle/layers/ied/connection-landings.types'
import type * as Core from '@dialecte/core'

/**
 * Connect what the IED's access points gained under the project's subnetworks, as the template connects them: a
 * connection of an access point the IED holds lands on the project's, a subnetwork's own settings stay the project's
 * (on an update from the IED's own file, an address value is written only when a report and a decision accept it, the
 * project's value staying given no report or no decisions, and a moved connection is left as is);
 * what is added takes its identity, names the IED as the project names it and its access point by uuid. Returns the
 * clone mappings of what it added.
 */
async function connectAccessPoints(
	tx: Core.Transaction<Config>,
	params: ConnectAccessPointsParams,
): Promise<Scl.CloneMapping[]> {
	const { instance, instanceRef, matchKey, policy, keyPairings } = params
	// what the IED holds now, the access points it gained included, as its lineage or the walk's key pass pairs it: a
	// connection to one names it
	const redirectMappings = await readInstanceRedirects(tx, { instance, matchKey, keyPairings })
	// what is added names the IED as the project names it from the start: never another IED of the source's name
	const { name: iedName } = await tx.getAttributes(instanceRef)
	// a connection the project already holds (by access point and subnetwork) takes what the new version adds to it,
	// and is not placed a second time
	const kinds = await readUpdateConnections(tx, {
		sourceQuery: params.sourceQuery,
		sourceIedRef: params.iedRef,
		instanceRef,
		iedName,
		redirectMappings,
		matchKey,
		description: params.description,
		sourceSubNetworks: params.sourceSubNetworks,
	})
	// the report's groups, read once for the pour and for what the placement leaves out
	const reportGroups = params.report ? allGroups(params.report) : undefined
	// the IED's own file: its address values are written when the report's decisions accept them, and a moved connection
	// stays as the project has it
	const ownFile = policy.placementIdentity === 'keep'
	const pours: ContributeResult[] = []
	for (const [sourceId, kind] of kinds) {
		if (kind.kind !== 'connected' || (ownFile && kind.moved)) continue
		const projectId = kind.project
		const poured = await contribute(tx, {
			sourceQuery: params.sourceQuery,
			source: { tagName: 'ConnectedAP', id: sourceId },
			target: { tagName: 'ConnectedAP', id: projectId },
			scope: params.description.scope,
			matchKey,
			contributedChildren: CONTRIBUTED_CHILDREN,
			rewrittenTexts:
				ownFile && params.report && params.decisions ? CONNECTION_VALUE_TAGS : undefined,
			placeholderLineages: params.placeholderLineages,
			redirectMappings,
			landsRoot: false,
			leftOut: heldConnectionsLeftOut({ groups: reportGroups, decisions: params.decisions }),
		})
		pours.push(poured)
	}
	const placed = await placeIedCommunication(tx, {
		sourceQuery: params.sourceQuery,
		iedRef: params.iedRef,
		anchor: params.anchor,
		matchKey,
		placeholderLineages: params.placeholderLineages,
		redirectMappings,
		iedName,
		description: params.description,
		sourceSubNetworks: params.sourceSubNetworks,
		connectionLandings: params.connectionLandings,
		leftOut: new Set([
			...(params.leftOut ?? []),
			...notPlaced({
				kinds,
				accepted: acceptedConnections({ groups: reportGroups, decisions: params.decisions }),
			}),
		]),
	})
	const communication = {
		cloneMappings: [...pours.flatMap((poured) => poured.cloneMappings), ...placed.cloneMappings],
		redirectMappings: [
			...pours.flatMap((poured) => poured.redirectMappings),
			...placed.redirectMappings,
		],
	}
	await finalizeClonedIdentity(tx, {
		cloneMappings: communication.cloneMappings,
		mode: policy.placementIdentity,
		redirectMappings: communication.redirectMappings,
	})
	await bindConnections(tx, { ied: instanceRef, cloneMappings: communication.cloneMappings })
	return communication.cloneMappings
}

/**
 * The source connections the placement leaves out: those a project connection already takes (poured into it), and an
 * unconnected access point's the consumer did not take: its group skipped, or no group of it accepted.
 */
function notPlaced(params: {
	kinds: ReadonlyMap<string, UpdateConnectionKind>
	accepted: ReadonlySet<string> | undefined
}): string[] {
	const { kinds, accepted } = params
	return [...kinds]
		.filter(
			([id, { kind }]) =>
				kind === 'connected' ||
				(kind === 'added' && Boolean(accepted)) ||
				(kind === 'unconnected' && accepted && !accepted.has(id)),
		)
		.map(([id]) => id)
}

/** The source records the decisions leave out of a held connection's pour; none when no decisions are given (everything is poured). */
function heldConnectionsLeftOut(params: {
	groups: DecisionGroup[] | undefined
	decisions: DecisionMap | undefined
}): ReadonlySet<string> | undefined {
	const { groups, decisions } = params
	if (!groups || !decisions) return undefined
	return leftOutRefIds({ groups, decisions }).sourceIds
}

/** The source records the decisions accept; none when the update is given no decisions (everything is written). */
function acceptedConnections(params: {
	groups: DecisionGroup[] | undefined
	decisions: DecisionMap | undefined
}): ReadonlySet<string> | undefined {
	const { groups, decisions } = params
	if (!groups || !decisions) return undefined
	return acceptedRefIds({ groups, decisions }).sourceIds
}

/**
 * The open ISD's Communication reconciled with the other version's, as the groups of its own report instance decide
 * (everything the other version brings without decisions): paired by uuid, names and values following, an element
 * only in the open ISD kept unless its removal is accepted. Returns the clone mappings of what it added.
 */
async function reconcileFileCommunication(
	tx: Core.Transaction<Config>,
	params: ReconcileFileCommunicationParams,
): Promise<Scl.CloneMapping[]> {
	const { communications, policy, report, decisions } = params
	const groups = groupsForInstance(report, communications.target.id ?? '')
	const { cloneMappings } = await reconcile(tx, {
		sourceQuery: params.sourceQuery,
		sourceRootRef: communications.source,
		instanceRootRef: communications.target,
		accepted: decisions ? acceptedRefIds({ groups, decisions }) : undefined,
		overrides: decisions ? collisionOverrides({ groups, decisions }) : undefined,
		matchKey: policy.matchKey,
		identityMode: policy.identityMode,
		bumpsCollisions: policy.bumpsCollisions,
		removalBase: params.removalBase,
		namesFollow: policy.namesFollow,
		placeholderLineages: params.placeholderLineages,
		redirectMappings: params.redirectMappings,
		pinnedMatches: communications.pinnedMatches,
	})
	const reportInstance = reportInstanceById(report, communications.target.id ?? '')
	if (reportInstance) annotateInstance({ reportInstance, added: sourceToTargetMap(cloneMappings) })
	return cloneMappings
}

/**
 * The recipe of `tx.lifecycle.update.ied` (which then releases what it wrote, see `public-recipes.ts`): update the IED of
 * the project placed from a template ISD or an ICD with a newer version of it: the one `targetInstance` names among those
 * carrying the source IED's lineage (required when the project holds several, `TARGET_INSTANCE_REQUIRED`), else, the
 * file carrying no uuids, the IED `targetInstance` names (see `resolveIedScenario`, `ReportInstance.correlation`); or place it when the project holds none (`instantiate.ied`); with
 * `scenario: 'fork'`, the IED of an open ISD with another version of the same file, its Communication and its
 * specification with it.
 * A placement follows `collisions` and reads the report's decisions for the IED's name only. Updating an IED the project
 * holds, given a report and decisions, writes what they accept (see `reconcileIed`), a group waiting for a decision left
 * out refused (`DECISION_REQUIRED`) before anything is written; without, everything the revision brings (but an address
 * value an IID gives otherwise on a connection the project holds, which stays the project's unless a report and a decision accept it) (given a `baseQuery`, an element the project and the newer version both changed is refused `DECISION_REQUIRED`), a change to another
 * IED with its cleanup included: run `query.lifecycle.report` first to see and decide what would (for an ICD, with the
 * `targetInstance` updated or `scenario: 'template'`: a report made with neither places a new IED). A report given
 * runs this update only if made for it: every field of its target is compared as `apply` compares it
 * (`REPORT_TARGET_MISMATCH`, `meta.field`), `targetInstance` included, before anything is written. The specification an
 * ISD carries beside the IED is updated with it.
 *
 * @intent update an S-IED from a newer revision of its template ISD, update a real IED from a new version of its ICD, reconcile an IED with its template, update the specification of an S-IED (its functions and LNodes), update an open ISD from another version of it
 */
export async function ied(
	tx: Core.Transaction<Config>,
	params: UpdateIedParams,
): Promise<AppliedInstance<'IED'>[]> {
	const { sourceQuery, iedRef, anchor, fileType, scenario = 'template' } = params
	const policy = scenarioPolicy({ scenario })
	assertRevisionBaseFits({ verb: 'ied', scenario, baseQuery: params.baseQuery })
	// a report made for another target than this update's (an ICD reported with no scenario runs instantiate) is refused
	// whole, as `apply` compares it, before anything is written
	if (params.report) {
		const common = {
			verb: 'ied' as const,
			sourceQuery,
			ref: iedRef,
			anchor,
			targetInstance: params.targetInstance,
			baseQuery: params.baseQuery,
			collisions: params.collisions,
			connectionLandings: params.connectionLandings,
			leftOut: params.leftOut,
		}
		// narrowed on the scenario, each arm a target `apply` reads
		const target: LifecycleTarget =
			scenario === 'fork' ? { ...common, scenario } : { ...common, scenario }
		const asked = await reportTargetOf(tx, target)
		assertReportTarget({ made: params.report.target, asked })
	}
	// the decision `query.lifecycle.scenarioOf` reads too: the IED updated, or a placement offered
	const { instance, correlation, updatesProjectIed } = await resolveIedScenario(tx, {
		sourceQuery,
		iedRef,
		scenario,
		fileType,
		targetInstance: params.targetInstance,
		operation: 'apply (ied)',
	})
	if (!instance) {
		const placed = await instantiateIed(tx, {
			sourceQuery,
			iedRef,
			anchor,
			fileType,
			scenario,
			connectionLandings: params.connectionLandings,
			leftOut: params.leftOut,
			keepNameTypesFrom: params.keepNameTypesFrom,
			collisions: params.collisions,
			// the decisions name the IED only: what the specification's groups give is not read here
			overrides: collisionOverrides({
				groups: firstTimeGroups(params.report, {}).filter(isIedGroup),
				decisions: params.decisions ?? new Map(),
			}),
		})
		return [{ ref: placed.iedRef, placement: 'placed' }]
	}
	// a group waiting for a decision is decided, and what the decisions accept holds together, before anything is written
	if (params.report && params.decisions) {
		const groups = allGroups(params.report)
		assertRequiredDecisionsTaken({ groups, decisions: params.decisions })
		assertDecisionsCoherent({ groups, decisions: params.decisions })
	}
	const removalBase = await resolveRemovalBase({
		policy,
		sourceQuery,
		baseQuery: params.baseQuery,
	})
	return reconcileIed(tx, {
		...params,
		instance,
		correlation,
		updatesProjectIed: updatesProjectIed === true,
		policy,
		removalBase,
		placeholderLineages: new Set(),
	})
}

/**
 * Write what a report lists for an IED of the project a newer revision of its template updates: its tree reconciled
 * with the template's as the IED's groups decide (a logical node gained added, one dropped removed, a type changed
 * followed, a value the project may set kept unless taken over), the references it gained repointed onto what the
 * project holds, the revision recorded in its `IEDSourceFiles` when anything the template brings is accepted. What its
 * access points gained connects under the project's subnetworks, naming the IED as the project names it; what the
 * project holds there is its own (a subnetwork's settings, an address: on an update from the IED's own file, one the
 * file gives otherwise is written only when a report and a decision accept it). The IED keeps its project name and its
 * identity. In another IED it writes what an accepted group changes there, and clears the control block of each input
 * subscribed to data its entries no longer send (`clearLostSubscriptions`). The specification an ISD carries beside it
 * follows (`reconcileIedSpecification`): told by what binds to the IED before the update, updated as `update.ssd`
 * updates a substation scope, its gained `LNode`s bound to the IED as it then stands; placed when the project holds
 * none of it. The revision is recorded when anything of the file is accepted. Returns the IED, `reconciled`.
 */
export async function reconcileIed(
	tx: Core.Transaction<Config>,
	params: ReconcileIedParams,
): Promise<AppliedInstance<'IED'>[]> {
	const { sourceQuery, instance, report, decisions, policy } = params
	const { matchKey } = policy
	const groups = groupsForInstance(report, instance.id)
	const instanceRef = toRef(instance) as Scl.Ref<'IED'>
	// the source Communication, read once for the landings' check and the connections
	const description = await readCommunicationOf(sourceQuery, { iedRef: params.iedRef })
	const sourceSubNetworks = await readSourceSubNetworks(sourceQuery, {
		descriptions: [description],
	})
	// a landing the file cannot have is refused before anything is written
	await assertConnectionLandings(tx, {
		sourceQuery,
		iedRef: params.iedRef,
		anchor: params.anchor,
		matchKey,
		connectionLandings: params.connectionLandings,
		leftOut: params.leftOut,
		instanceRef,
		description,
		sourceSubNetworks,
		operation: 'update (ied)',
	})
	// the specification beside the IED, told by what binds to it before the update changes the IED
	const specification = await readIedSpecification(tx, {
		sourceQuery,
		fileType: params.fileType,
		iedRef: instanceRef,
		matchKey,
	})
	// what the update holds, read once, as the report read it: what of the specification it leaves out is not held
	const held = await withUpdateHolds({
		removalBase: params.removalBase,
		sourceQuery,
		target: tx,
		leftOut: specification?.scope.leftOut,
	})
	// given the version the IED was placed from, it is the one the IED records, or the update is refused unwritten
	const checked = await checkTemplateBase({
		reader: tx,
		removalBase: held,
		instanceRef,
		fileType: params.fileType,
	})
	// given the version the IED was placed from, the project, that version and the newer one are paired, once
	const removalBase = await withBasePairing(tx, {
		removalBase: checked.removalBase,
		sourceQuery,
		sourceIedRef: params.iedRef,
		instanceRef,
		fileType: params.fileType,
	})
	// given the version the IED was placed from, and it paired: one value, every later step reads it
	const checkedBase = removalBase.kind === 'template-base' && removalBase.pairing !== undefined
	const before = await tx.any.getTree(instanceRef)
	// what the project changed and the newer version drops, or the project deleted and it changed, is never settled for
	// the user; nor is an edit of the device's parts that waits for a take-over or a keep: refused before any write
	const editViews = await assertNoUndecidedConflicts(tx, {
		removalBase,
		instanceTree: before ?? undefined,
		reconcileParams: params,
	})
	// one set of the guard's reads for the IED's update: its reconcile and the subscriptions it loses share it, read
	// again once the update writes
	const guard = createGuardReads(tx)
	// the inputs of other IEDs subscribed to what the IED's data sets send, read before the update changes them
	const subscriptions = before ? await readSubscriptionsTo(tx, { instance: before }) : []

	// a logical node the system tool made gives way to the device file's of its key, before the walk adds it
	await giveWayToSource(tx, { ...params, instanceRef, groups, removalBase })
	const { cloneMappings, keyPairings } = await reconcileIedTree(tx, {
		...params,
		removalBase,
		groups,
		guard,
		editViews,
		checkedBase,
		// the IED's entry for the project's own file is the project's, read when the walk meets an entry
		projectFileUuid: projectFileUuidReader(tx),
	})
	const connections = await reconcileConnections(tx, {
		...params,
		removalBase,
		instanceRef,
		matchKey,
		keyPairings,
		description,
		sourceSubNetworks,
	})
	const added = [...cloneMappings, ...connections]
	// a reference the update added may name an element the IED already holds, or one it added: it names the project's
	await repointAddedReferences(tx, {
		cloneMappings: added,
		instanceRootRef: instance,
		matchKey,
		// given the version the IED was placed from, what the pairing found stands for what the added elements name
		redirectMappings:
			removalBase.kind === 'template-base' ? removalBase.pairing?.redirects : undefined,
	})
	// an input of another IED whose entries all went no longer names their control block
	await clearLostSubscriptions(tx, { subscriptions, instanceRef, guard })
	const reportInstance = reportInstanceById(report, instance.id)
	if (reportInstance) annotateInstance({ reportInstance, added: sourceToTargetMap(added) })
	// the specification follows, its LNodes bound to the IED as it now stands
	if (specification) {
		// the specification is not paired with the base: the lineage tells what it loses
		await reconcileIedSpecification(tx, {
			...params,
			removalBase: specificationRemovalBase(held),
			instanceRef,
			specification,
		})
	}

	// when anything of the file is written (its specification included)
	// (given the version the IED was placed from, it holds the newer one whatever its groups decided)
	const reported = report ? allGroups(report) : groups
	if (checkedBase || followsSource({ groups: reported, decisions }))
		await settleRevision(tx, {
			...params,
			instanceRef,
			added,
			editViews,
			bringsChange: !report || reported.some((group) => group.change !== 'target-only'),
		})
	return [{ ref: instanceRef, placement: 'reconciled' }]
}

/**
 * In an IED the update starts from, the logical nodes the system tool made that hold the key of one the source adds take
 * the next free `inst`, each with the group of the source node it gives way to (all of them without decisions).
 */
async function giveWayToSource(tx: Core.Transaction<Config>, params: GiveWayParams): Promise<void> {
	if (!startsFromNamedIed(params) && params.removalBase.kind !== 'template-base') return
	const renumberings = await readSystemRenumbering(tx, {
		sourceQuery: params.sourceQuery,
		iedRef: params.iedRef,
		instanceRef: params.instanceRef,
		matchKey: params.policy.matchKey,
	})
	const { decisions, groups } = params
	await writeSystemRenumbering(tx, {
		renumberings,
		acceptedSourceIds: decisions ? acceptedRefIds({ groups, decisions }).sourceIds : undefined,
	})
}

/**
 * The IED's tree reconciled with the source's as its groups decide: the root held when the update starts from it, the
 * values taken over written. Returns what it added and what its key pass paired.
 */
async function reconcileIedTree(
	tx: Core.Transaction<Config>,
	params: ReconcileIedTreeParams,
): Promise<ReconcileResult> {
	const { groups, decisions, policy } = params
	return reconcile(tx, {
		sourceQuery: params.sourceQuery,
		sourceRootRef: params.iedRef,
		instanceRootRef: params.instance,
		// an IED the update starts from is the source IED's counterpart by decision: never removed
		pinnedRoot: startsFromNamedIed(params),
		accepted: decisions ? acceptedRefIds({ groups, decisions }) : undefined,
		overrides: decisions ? collisionOverrides({ groups, decisions }) : undefined,
		keepNameTypesFrom: params.keepNameTypesFrom,
		matchKey: policy.matchKey,
		identityMode: policy.identityMode,
		bumpsCollisions: policy.bumpsCollisions,
		removalBase: params.removalBase,
		namesFollow: policy.namesFollow,
		placeholderLineages: params.placeholderLineages,
		takeOver: params.takeOver,
		notPermitted: params.notPermitted,
		keep: params.keep,
		editViews: params.editViews,
		checkedBase: params.checkedBase,
		supervision: params.supervision,
		guard: params.guard,
		projectFileUuid: params.projectFileUuid,
	})
}

/**
 * What an update that writes anything of the file settles: what it wrote naming the file's IED by its own name names
 * the IED as the project names it, and the IED records the revision.
 */
async function settleRevision(
	tx: Core.Transaction<Config>,
	params: SettleRevisionParams,
): Promise<void> {
	await followSourceIedName(tx, {
		sourceQuery: params.sourceQuery,
		iedRef: params.iedRef,
		instanceRef: params.instanceRef,
		added: params.added,
		takeOver: params.takeOver,
		writtenValueIds: new Set(
			[...(params.editViews?.threeWay.values.values() ?? [])]
				.filter((item) => item.outcome === 'theirs')
				.map((item) => item.projectId),
		),
	})
	if (params.policy.writesProvenance || (params.updatesProjectIed && params.bringsChange))
		await recordRevision(tx, params)
}

/**
 * What an IED update writes of the Communication: on a fork on an open ISD, the file's Communication follows the other
 * version as its own groups decide; otherwise what the IED's access points gained connects to the project's subnetworks.
 * Returns the clone mappings of what it added.
 */
async function reconcileConnections(
	tx: Core.Transaction<Config>,
	params: ConnectAccessPointsParams,
): Promise<Scl.CloneMapping[]> {
	const fileCommunications = await readFileCommunications(tx, {
		sourceQuery: params.sourceQuery,
		anchor: params.anchor,
		policy: params.policy,
	})
	if (!fileCommunications) return connectAccessPoints(tx, params)
	// the other version's connections name its IED and access points: they land on the open document's as the walk paired them
	const redirectMappings = await readFileCommunicationRedirects(tx, {
		sourceQuery: params.sourceQuery,
		iedRef: params.iedRef,
		instance: params.instance,
		matchKey: params.matchKey,
		keyPairings: params.keyPairings,
	})
	return reconcileFileCommunication(tx, {
		...params,
		communications: fileCommunications,
		redirectMappings,
	})
}

/**
 * The revision an IED now holds: its own reference names the file; an IED the update started from takes the source
 * IED's uuid as its lineage, so the next update from this document finds it by lineage.
 */
async function recordRevision(
	tx: Core.Transaction<Config>,
	params: ReconcileIedParams & { instanceRef: Scl.Ref<'IED'> },
): Promise<void> {
	const { sourceQuery, iedRef, instanceRef, correlation, policy } = params
	await writeProvenance(tx, {
		sourceQuery,
		target: { anchor: 'ied', root: instanceRef, fileType: params.fileType },
	})
	if (correlation !== 'started-from') return
	const { uuid } = await sourceQuery.getAttributes(iedRef)
	if (uuid) await tx.update(instanceRef, { attributes: { [policy.matchKey]: uuid } })
}

/** Whether a group is the placed IED's own, the one its name is decided in. */
function isIedGroup(group: DecisionGroup): boolean {
	return group.primary.tagName === 'IED'
}

/**
 * Refuse, before anything is written, what the consumer has not decided: an edit of the device's parts that waits for
 * `takeOver` or `keep` (`notPermitted: 'decide'`), and, given no decisions, an element both sides touched (one the newer
 * version drops that the project changed inside, one the project deleted that the newer version changed). The edits are
 * read once, here: the views are handed to the reconcile, which does not read them again.
 */
async function assertNoUndecidedConflicts(
	tx: Core.Transaction<Config>,
	params: AssertNoUndecidedParams,
): Promise<EditViews | undefined> {
	const { removalBase, instanceTree, reconcileParams } = params
	if (removalBase.kind !== 'template-base' || !removalBase.pairing) return undefined
	const { pairing } = removalBase
	const views = instanceTree
		? await readEditViews(reconcileParams.sourceQuery, {
				sourceTree: pairing.theirsRoot,
				instanceTree,
				namesFollow: reconcileParams.policy.namesFollow,
				notPermitted: reconcileParams.notPermitted,
				keep: reconcileParams.keep,
				takeOver: reconcileParams.takeOver,
				basePairing: pairing,
			})
		: undefined
	const edits = views?.notPermitted
	const undecided = [
		...(edits ? undecidedEditIds(edits) : []),
		...(views?.threeWay.undecided ?? []),
	]
	// a device part the project deleted is put back when the update applies the rule; it waits for a decision otherwise
	const deviceOwned = edits?.deletions ?? new Set<string>()
	const conflicts = reconcileParams.decisions
		? []
		: [
				...pairing.removedButChanged,
				...(reconcileParams.notPermitted === 'decide'
					? [...new Set([...deviceOwned, ...pairing.deletedButChanged])]
					: [...pairing.deletedButChanged].filter((id) => !deviceOwned.has(id))),
			]
	const elementIds = [...conflicts, ...undecided]
	if (elementIds.length === 0) return views
	throwDialecteError(SCL_ERRORS.DECISION_REQUIRED, {
		meta: { elementIds },
		detail: `the update names no decision for ${elementIds.length} element(s) the project and the newer version both changed`,
	})
}
