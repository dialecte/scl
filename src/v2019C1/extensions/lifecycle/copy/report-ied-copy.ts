import { describeIedCopy } from './describe-ied-copy'

import { judgeKeyTaken } from '@/v2019C1/extensions/lifecycle/constraints/judge-key-taken'
import { assembleReport, diff } from '@/v2019C1/extensions/lifecycle/engine/diff'
import { withCompanion } from '@/v2019C1/extensions/lifecycle/layers/ied/carried-ied-placement'
import { withNameClaim } from '@/v2019C1/extensions/lifecycle/layers/ied/ied-name-collision'
import { withoutLeftOut } from '@/v2019C1/extensions/lifecycle/report/query/prune-left-out'
import { buildReportInstance } from '@/v2019C1/extensions/lifecycle/report/query/report-instance'
import { scenarioPolicy } from '@/v2019C1/extensions/lifecycle/scenario-policy'

import type { IedCopyDescription } from './describe-ied-copy.types'
import type {
	ReportIedCopyInstanceParams,
	ReportIedCopyParams,
	WithRenewalsParams,
} from './report-ied-copy.types'
import type { Config } from '@/v2019C1/config'
import type {
	DiffNode,
	DiffReport,
	InstanceDiff,
	ReportInstance,
} from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type * as Core from '@dialecte/core'

/**
 * Report (read-only) what copying an IED adds to the project: the IED whole under the name it takes (its group tells
 * the name the project holds, when it does), with the connections it adds as companions of its group, the identifiers
 * it renews as attribute changes of the nodes holding them, and a group per family of the references it carries to
 * other IEDs, dropped by default. What the copy leaves out or does not carry is in the report's warnings. The same
 * description serves the apply.
 */
export async function reportIedCopy(
	query: Core.Query<Config>,
	params: ReportIedCopyParams,
): Promise<DiffReport> {
	const { sourceQuery, iedRef, anchor, copySource } = params
	const description = await describeIedCopy(query, {
		sourceQuery,
		copySource,
		ref: iedRef,
		anchor,
		diffPolicy: params.diffPolicy,
		placeholderLineages: params.placeholderLineages,
	})
	const reportInstance = await reportIedCopyInstance(query, { ...params, description })
	const report = assembleReport({ instances: [reportInstance], templateRoots: [reportInstance] })
	const waits = reportInstance.groups.some((group) => group.requiresDecision === 'name-taken')
	return {
		...report,
		...(waits ? { needsDecisions: true } : {}),
		...(description.warnings.length > 0 ? { warnings: [...description.warnings] } : {}),
	}
}

/** The IED's group telling the key a sibling holds and the name the copy takes instead, as the apply writes it. */
async function withKeyTaken(
	query: Core.Query<Config>,
	params: {
		reportInstance: ReportInstance
		description: IedCopyDescription
		anchor: ReportIedCopyParams['anchor']
	},
): Promise<ReportInstance> {
	const { reportInstance, description, anchor } = params
	const { claim } = description
	if (!claim.taken) return reportInstance
	const { keyTaken } = await judgeKeyTaken(query, {
		parentRef: anchor,
		tagName: 'IED',
		candidate: { name: claim.name },
	})
	if (!keyTaken) return reportInstance
	return {
		...reportInstance,
		groups: reportInstance.groups.map((group) =>
			group.primary.tagName === 'IED'
				? { ...group, keyTaken: { ...keyTaken, proposed: { name: claim.proposal } } }
				: group,
		),
	}
}

/**
 * The diff with each value the copy renews listed on the added node holding it: the value of the source, the one written.
 * A node of the tree and the same node as a group names it come out as one node, as the engine builds them.
 */
function withRenewals(params: WithRenewalsParams): WithRenewalsParams['instanceDiff'] {
	const { instanceDiff, renewals } = params
	const byId = Map.groupBy(renewals, ({ id }) => id)
	const renewed = new Map<string, DiffNode>()
	function renew(node: DiffNode): DiffNode {
		const sourceId = node.sourceRef?.id
		const done = sourceId ? renewed.get(sourceId) : undefined
		if (done) return done
		const own = byId.get(sourceId ?? '')
		const result: DiffNode = {
			...node,
			...(own
				? {
						attributeChanges: [
							...(node.attributeChanges ?? []),
							...own.map(({ attribute, value, renewed: after }) => ({
								name: attribute,
								before: value,
								after,
							})),
						],
					}
				: {}),
			children: node.children.map(renew),
		}
		if (sourceId) renewed.set(sourceId, result)
		return result
	}
	return {
		...instanceDiff,
		root: renew(instanceDiff.root),
		groups: instanceDiff.groups.map((group) => ({
			...group,
			primary: renew(group.primary),
			companions: group.companions.map(renew),
		})),
	}
}

/**
 * The diff without the identity collisions that compare the name of the source IED. The engine marks a collision on a
 * connection the placement adds, comparing it as the source holds it (naming the source IED) with the connections the
 * project holds on the subnetwork, when they name the same access point: inside one document that is the original's own
 * connection, from another document it is the same IED held there. The copy writes the connection naming itself, never
 * the source name, so such a mark is false; left in the report it would stop the IED's group (a group with a collision
 * waits for a decision, and the apply writes nothing while one is missing). Stripped when the copy is written under
 * another name and the key compared includes the IED name, whatever connection it collides with: the claim guarantees no
 * IED of the project holds the written name, so no connection of a valid document names it. Every other collision, and
 * every one of a copy keeping the source name, stays.
 */
function withoutIdentityCollisions(
	instanceDiff: InstanceDiff,
	own: { renamed: boolean },
): InstanceDiff {
	function uncollided(node: DiffNode): DiffNode {
		return uncollidedNode({ node, own })
	}
	return {
		...instanceDiff,
		root: uncollided(instanceDiff.root),
		groups: instanceDiff.groups.map((group) => ({
			...group,
			primary: uncollided(group.primary),
			companions: group.companions.map(uncollided),
		})),
	}
}

/** A node and what is below it, without the collisions on the source name. */
function uncollidedNode(params: { node: DiffNode; own: { renamed: boolean } }): DiffNode {
	const { node, own } = params
	const { identityCollision, ...rest } = node
	const produced = identityCollision && own.renamed && identityCollision.fields.includes('iedName')
	return {
		...(produced ? rest : node),
		children: node.children.map((child) => uncollidedNode({ node: child, own })),
	}
}

/**
 * The report instance of the copy of one IED, from its description: the IED whole under the name it takes (its group tells
 * the name the project holds, when it does), the connections it adds as companions of its group, the identifiers it renews
 * as attribute changes. The groups of references the description carries come with it.
 */
// dialecte-allow duplicate-read: the instance of one IED of a set, the part of `reportIedCopy` the Bay copy reuses per IED
export async function reportIedCopyInstance(
	query: Core.Query<Config>,
	params: ReportIedCopyInstanceParams,
): Promise<ReportInstance> {
	const { sourceQuery, iedRef, anchor, description } = params
	const policy = scenarioPolicy({ scenario: 'copy' })
	const iedDiff = await diff({
		sourceQuery,
		targetQuery: query,
		sourceRootRef: iedRef,
		diffPolicy: params.diffPolicy,
		placeholderLineages: params.placeholderLineages,
	})
	const communication = description.communicationDiff
	const placement = withCompanion({
		instanceDiff: withRenewals({
			instanceDiff: withoutLeftOut({ instanceDiff: iedDiff, leaveOut: description.leaveOut }),
			renewals: description.renewals,
		}),
		iedRef,
		companion:
			communication &&
			withoutIdentityCollisions(communication, {
				renamed: description.claim.proposal !== description.claim.sourceName,
			}),
	})
	const built = await buildReportInstance(query, {
		instanceDiff: placement,
		instance: undefined,
		sourceQuery,
		sourceRef: iedRef,
	})
	const named = await withKeyTaken(query, { reportInstance: built, description, anchor })
	const reportInstance = await withNameClaim(query, {
		reportInstance: { ...named, groups: [...named.groups, ...description.groups] },
		sourceQuery,
		iedRef,
		anchor,
		collisions: params.collisions,
		placementIdentity: policy.placementIdentity,
		claim: description.claim,
	})
	return reportInstance
}
