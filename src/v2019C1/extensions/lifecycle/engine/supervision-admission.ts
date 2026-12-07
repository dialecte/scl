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
	SupervisionFinding,
	SupervisionRefusal,
} from './supervision-admission.types'
import type { MatchKey } from '@/v2019C1/extensions/lifecycle/scenario-policy.types'
import type { AnyTreeRecord } from '@dialecte/core'

/**
 * Which of the project's own supervision logical nodes (`LGOS`, `LSVS`) the update writes, read once for the IED from
 * the device file's `SupSubscription` (`maxGo`, `maxSv`, absent or 0: only the file's own logical nodes). One the
 * project made — it carries no lineage and the file does not hold it — is admitted only when its category's maximum is
 * above 0, its logical device is the file's, it references the type (the content, not the id) of a logical node of its class the
 * file holds in that device; and when the written ones (the file's, then the project's
 * in document order) stay within the maximum. A refused one is removed whatever the decisions. When the maximum is above
 * 0 and the file drops the last logical node of a category, the project's first is kept. The file's own logical nodes are
 * never refused; passing the maximum with them is told, not stopped. A fork, which has no capabilities, reads none.
 */
export async function readSupervisionAdmission(params: {
	sourceTree: AnyTreeRecord
	instanceTree: AnyTreeRecord
	matches: ReadonlyMap<string, string>
	matchKey: MatchKey
	capabilities: IedCapabilities
	/** Whether the project's capabilities are read (`namesFollow: 'project'`). */
	reads: boolean
	/** Whether the project's `LNodeType` of that id and the file's hold the same content, whatever their ids. */
	sameType: SameLnType
}): Promise<SupervisionAdmission> {
	const { sourceTree, instanceTree, matches, matchKey, capabilities } = params
	if (!params.reads || sourceTree.tagName !== 'IED' || instanceTree.tagName !== 'IED')
		return NO_SUPERVISION_ADMISSION
	const matchedInstanceIds = new Set(matches.values())
	const refused = new Map<string, SupervisionRefusal>()
	const keptLast = new Set<string>()
	const findings: SupervisionFinding[] = []
	for (const sourceAccessPoint of sourceTree.tree.filter(
		(child) => child.tagName === 'AccessPoint',
	)) {
		const instanceAccessPoint = instanceTree.tree.find(
			(child) => child.id === matches.get(sourceAccessPoint.id),
		)
		if (!instanceAccessPoint) continue
		const name = readAttribute({ record: instanceAccessPoint, name: 'name', defaults: 'none' })
		const limits = capabilities.supSubscription.get(name) ?? capabilities.supSubscription.get('')
		for (const lnClass of ['LGOS', 'LSVS'] as const) {
			const maximum = limits?.[SUPERVISION_MAXIMUM_ATTRIBUTE[lnClass]] ?? 0
			const category = await readCategory({
				sourceAccessPoint,
				instanceAccessPoint,
				lnClass,
				maximum,
				matches,
				matchedInstanceIds,
				matchKey,
				sameType: params.sameType,
			})
			for (const [id, reason] of category.refused) refused.set(id, reason)
			for (const id of category.keptLast) keptLast.add(id)
			findings.push(...category.findings)
		}
	}
	return { refused, keptLast, findings }
}

/** One category of one access point: the project's logical nodes refused or kept, and what to tell of the maximum. */
async function readCategory(params: {
	sourceAccessPoint: AnyTreeRecord
	instanceAccessPoint: AnyTreeRecord
	lnClass: 'LGOS' | 'LSVS'
	maximum: number
	matches: ReadonlyMap<string, string>
	matchedInstanceIds: ReadonlySet<string>
	matchKey: MatchKey
	sameType: SameLnType
}): Promise<SupervisionAdmission> {
	const { sourceAccessPoint, instanceAccessPoint, lnClass, maximum, matches } = params
	const sourceDevices = logicalDevicesOf(sourceAccessPoint)
	const fileNodes = sourceDevices.flatMap((device) => nodesOfClass({ device, lnClass }))
	const refused = new Map<string, SupervisionRefusal>()
	const keptLast = new Set<string>()
	const findings: SupervisionFinding[] = []
	const unmatched = logicalDevicesOf(instanceAccessPoint).flatMap((device) => {
		const sourceDevice = sourceDevices.find((candidate) => matches.get(candidate.id) === device.id)
		// a device the file no longer holds goes with its logical nodes
		if (!sourceDevice) return []
		return nodesOfClass({ device, lnClass })
			.filter((node) => !params.matchedInstanceIds.has(node.id))
			.map((node) => ({ node, sourceDevice }))
	})
	function hasLineage(node: AnyTreeRecord): boolean {
		return readAttribute({ record: node, name: params.matchKey, defaults: 'none' }) !== ''
	}
	let written = fileNodes.length
	let overMax = false
	let admittedOwn = 0
	for (const { node, sourceDevice } of unmatched.filter(({ node }) => !hasLineage(node))) {
		const admitted =
			maximum > 0 &&
			(await isAdmittedBy({ node, sourceDevice, lnClass, sameType: params.sameType }))
		if (!admitted) {
			refused.set(node.id, 'supervision-not-admitted')
		} else if (written + 1 > maximum) {
			refused.set(node.id, 'supervision-over-max')
			overMax = true
		} else {
			written++
			admittedOwn++
		}
	}
	if (overMax || (maximum > 0 && fileNodes.length > maximum))
		findings.push({ kind: 'over-max', lnClass, maximum, written })
	const dropped = unmatched.find(({ node }) => hasLineage(node))
	if (maximum > 0 && fileNodes.length === 0 && admittedOwn === 0 && dropped) {
		keptLast.add(dropped.node.id)
		findings.push({
			kind: 'last-removed',
			lnClass,
			maximum,
			written: 0,
			logicalNode: toRef(dropped.node),
		})
	}
	return { refused, keptLast, findings }
}

/**
 * Whether the file's device holds a logical node of the class that references the type the project's one does (the same
 * `LNodeType`, not the same id: an import may have renamed it). A number the file's logical node holds is no refusal:
 * the update renumbers the project's one (6.md:2313, a modified unique number).
 */
async function isAdmittedBy(params: {
	node: AnyTreeRecord
	sourceDevice: AnyTreeRecord
	lnClass: 'LGOS' | 'LSVS'
	sameType: SameLnType
}): Promise<boolean> {
	const { node, sourceDevice, lnClass } = params
	const instanceId = readAttribute({ record: node, name: 'lnType', defaults: 'none' })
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
	lnClass: 'LGOS' | 'LSVS'
}): AnyTreeRecord[] {
	return params.device.tree.filter(
		(child) =>
			isSupervisionLn(child) &&
			readAttribute({ record: child, name: 'lnClass', defaults: 'none' }) === params.lnClass,
	)
}
