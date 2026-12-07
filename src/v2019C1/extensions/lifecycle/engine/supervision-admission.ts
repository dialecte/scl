import { isSupervisionLn } from './change-ownership'
import {
	NO_SUPERVISION_ADMISSION,
	SUPERVISION_MAXIMUM_ATTRIBUTE,
} from './supervision-admission.constants'

import { toRef } from '@dialecte/core/helpers'

import { readAttribute } from '@/v2019C1/helpers'

import type { IedCapabilities } from './change-ownership.types'
import type {
	SameLnType,
	SupervisionAdmission,
	SupervisionClass,
	SupervisionFinding,
	SupervisionRefusal,
} from './supervision-admission.types'
import type { MatchKey } from '@/v2019C1/extensions/lifecycle/scenario-policy.types'
import type { AnyTreeRecord } from '@dialecte/core'

/**
 * Which of the project's supervision logical nodes (`LGOS`, `LSVS`) the update writes, read once for the IED from the
 * device file's `SupSubscription` (`maxGo`, `maxSv`). The maximum is the IED's: the `SupSubscription` of the file's IED
 * services, else the lowest of those its access points' services declare, absent or 0 meaning only the file's own
 * logical nodes. The written ones of a category are counted over the whole IED: the file's, then the ones the project
 * keeps that the file dropped (`keepsSupervision`, or the last one when the maximum is above 0 and the file holds none),
 * then the project's own, in document order. A kept one past the maximum is refused; so is an own one that the maximum
 * does not leave room for, or that is not admitted: its logical device is the file's and a logical node of its class in
 * that device, the file's or one kept, references the same type (the content, not the id). A number the file's logical
 * node holds is no refusal: the update renumbers the own one. A refused one is removed whatever the decisions. The
 * file's own logical nodes are never refused; passing the maximum with them is told, not stopped. A fork, which has no
 * capabilities, reads none.
 */
export async function readSupervisionAdmission(params: {
	sourceTree: AnyTreeRecord
	instanceTree: AnyTreeRecord
	matches: ReadonlyMap<string, string>
	matchKey: MatchKey
	capabilities: IedCapabilities
	/** Whether the project's capabilities are read (`namesFollow: 'project'`). */
	reads: boolean
	/** Whether the project's supervision stays its own: the ones the file dropped are kept (`Resolution.supervision`). */
	keepsSupervision: boolean
	/** Whether the project's `LNodeType` of that id and the file's hold the same content, whatever their ids. */
	sameType: SameLnType
}): Promise<SupervisionAdmission> {
	const { sourceTree, instanceTree, matches, capabilities } = params
	if (!params.reads || sourceTree.tagName !== 'IED' || instanceTree.tagName !== 'IED')
		return NO_SUPERVISION_ADMISSION
	const sourceAccessPoints = sourceTree.tree.filter((child) => child.tagName === 'AccessPoint')
	const placed = sourceAccessPoints.flatMap((sourceAccessPoint) => {
		const instanceAccessPoint = instanceTree.tree.find(
			(child) => child.id === matches.get(sourceAccessPoint.id),
		)
		return instanceAccessPoint ? [{ sourceAccessPoint, instanceAccessPoint }] : []
	})
	const refused = new Map<string, SupervisionRefusal>()
	const keptLast = new Set<string>()
	const findings: SupervisionFinding[] = []
	for (const lnClass of ['LGOS', 'LSVS'] as const) {
		const category = await readCategory({
			...params,
			lnClass,
			maximum: maximumOf({ capabilities, sourceAccessPoints, lnClass }),
			sourceAccessPoints,
			placed,
			matchedInstanceIds: new Set(matches.values()),
		})
		for (const [id, reason] of category.refused) refused.set(id, reason)
		for (const id of category.keptLast) keptLast.add(id)
		findings.push(...category.findings)
	}
	return { refused, keptLast, findings }
}

/**
 * The most logical nodes of a class the IED may hold: the file's IED-level `SupSubscription`, else the lowest of the
 * ones its access points declare (by the access point's name in the file), 0 when none declares it.
 */
function maximumOf(params: {
	capabilities: IedCapabilities
	sourceAccessPoints: readonly AnyTreeRecord[]
	lnClass: SupervisionClass
}): number {
	const { capabilities, sourceAccessPoints, lnClass } = params
	const attribute = SUPERVISION_MAXIMUM_ATTRIBUTE[lnClass]
	const ied = capabilities.supSubscription.get('')
	if (ied) return ied[attribute]
	const declared = sourceAccessPoints.flatMap((accessPoint) => {
		const limits = capabilities.supSubscription.get(
			readAttribute({ record: accessPoint, name: 'name', defaults: 'none' }),
		)
		return limits ? [limits[attribute]] : []
	})
	return declared.length > 0 ? Math.min(...declared) : 0
}

/** One category of the IED: the project's logical nodes refused or kept, and what to tell of the maximum. */
async function readCategory(params: {
	lnClass: SupervisionClass
	maximum: number
	sourceAccessPoints: readonly AnyTreeRecord[]
	placed: readonly { sourceAccessPoint: AnyTreeRecord; instanceAccessPoint: AnyTreeRecord }[]
	matches: ReadonlyMap<string, string>
	matchedInstanceIds: ReadonlySet<string>
	matchKey: MatchKey
	keepsSupervision: boolean
	sameType: SameLnType
}): Promise<SupervisionAdmission> {
	const { lnClass, maximum } = params
	const fileNodes = params.sourceAccessPoints
		.flatMap(logicalDevicesOf)
		.flatMap((device) => nodesOfClass({ device, lnClass }))
	const unmatched = params.placed.flatMap(({ sourceAccessPoint, instanceAccessPoint }) => {
		const sourceDevices = logicalDevicesOf(sourceAccessPoint)
		return logicalDevicesOf(instanceAccessPoint).flatMap((device) => {
			const sourceDevice = sourceDevices.find(
				(candidate) => params.matches.get(candidate.id) === device.id,
			)
			// a device the file no longer holds goes with its logical nodes
			if (!sourceDevice) return []
			return nodesOfClass({ device, lnClass })
				.filter((node) => !params.matchedInstanceIds.has(node.id))
				.map((node) => ({ node, device, sourceDevice }))
		})
	})
	const refused = new Map<string, SupervisionRefusal>()
	const keptLast = new Set<string>()
	const findings: SupervisionFinding[] = []
	const dropped = unmatched.filter(({ node }) => hasLineage(node, params.matchKey))
	const own = unmatched.filter(({ node }) => !hasLineage(node, params.matchKey))
	// the ones the file dropped that stay: all given the consumer's choice, else the first when the IED must keep one
	const lastKept =
		!params.keepsSupervision && maximum > 0 && fileNodes.length === 0 ? dropped.slice(0, 1) : []
	const kept = params.keepsSupervision ? dropped : lastKept
	let written = fileNodes.length
	let overMax = false
	const standing: typeof kept = []
	for (const entry of kept) {
		if (maximum > 0 && written + 1 > maximum) {
			refused.set(entry.node.id, 'supervision-over-max')
			overMax = true
			continue
		}
		written++
		standing.push(entry)
	}
	for (const entry of lastKept) {
		if (!standing.includes(entry)) continue
		keptLast.add(entry.node.id)
		findings.push({
			kind: 'last-removed',
			lnClass,
			maximum,
			written,
			logicalNode: toRef(entry.node),
		})
	}
	for (const { node, device, sourceDevice } of own) {
		const admitted =
			maximum > 0 &&
			(await isAdmittedBy({
				node,
				sourceDevice,
				kept: standing.filter((entry) => entry.device.id === device.id).map((entry) => entry.node),
				lnClass,
				sameType: params.sameType,
			}))
		if (!admitted) {
			refused.set(node.id, 'supervision-not-admitted')
		} else if (written + 1 > maximum) {
			refused.set(node.id, 'supervision-over-max')
			overMax = true
		} else {
			written++
		}
	}
	if (overMax || (maximum > 0 && fileNodes.length > maximum))
		findings.push({ kind: 'over-max', lnClass, maximum, written })
	return { refused, keptLast, findings }
}

function hasLineage(node: AnyTreeRecord, matchKey: MatchKey): boolean {
	return readAttribute({ record: node, name: matchKey, defaults: 'none' }) !== ''
}

/**
 * Whether a logical node of the class the update leaves in the device references the type the project's one does (the
 * same `LNodeType`, not the same id: an import may have renamed it): the file's in the matched device, or one the project
 * keeps there. A number the file's logical node holds is no refusal: the update renumbers the project's one.
 */
async function isAdmittedBy(params: {
	node: AnyTreeRecord
	sourceDevice: AnyTreeRecord
	kept: readonly AnyTreeRecord[]
	lnClass: SupervisionClass
	sameType: SameLnType
}): Promise<boolean> {
	const { node, sourceDevice, lnClass } = params
	const instanceId = readAttribute({ record: node, name: 'lnType', defaults: 'none' })
	// one the project keeps is in its own document: the same id is the same type
	const keptPeer = params.kept.some(
		(peer) => readAttribute({ record: peer, name: 'lnType', defaults: 'none' }) === instanceId,
	)
	if (keptPeer) return true
	for (const peer of nodesOfClass({ device: sourceDevice, lnClass })) {
		const sourceId = readAttribute({ record: peer, name: 'lnType', defaults: 'none' })
		if (await params.sameType({ sourceId, instanceId })) return true
	}
	return false
}

function logicalDevicesOf(accessPoint: AnyTreeRecord): AnyTreeRecord[] {
	return accessPoint.tree
		.filter((child) => child.tagName === 'Server')
		.flatMap((server) => server.tree.filter((child) => child.tagName === 'LDevice'))
}

function nodesOfClass(params: {
	device: AnyTreeRecord
	lnClass: SupervisionClass
}): AnyTreeRecord[] {
	return params.device.tree.filter(
		(child) =>
			isSupervisionLn(child) &&
			readAttribute({ record: child, name: 'lnClass', defaults: 'none' }) === params.lnClass,
	)
}
