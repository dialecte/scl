import { BAY1_P1 } from './connection-landings-test-steps.constants'
import { reportOrFail } from './ied-template-base-test-steps'

import { toDialecteError } from '@dialecte/core'
import { expect } from 'vitest'

import { onlyIed, projectRoot } from '@/v2019C1/extensions/lifecycle/apply/ied-placement-test-steps'
import { readAttribute } from '@/v2019C1/helpers'

import type {
	GroupDecider,
	LandingChoices,
	UpdateParams,
} from './connection-landings-test-steps.types'
import type { Config, Scl } from '@/v2019C1/config'
import type {
	DecisionGroup,
	DecisionMap,
	DiffNode,
	DiffReport,
} from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { ConnectionLanding } from '@/v2019C1/extensions/lifecycle/layers/ied/connection-landings.types'
import type * as Core from '@dialecte/core'
import type { DialecteError } from '@dialecte/core'

/** The report of the update of BAY1_P1 from the case's ICD, the options it is also given included. */
export async function reportOfTheUpdate(params: UpdateParams): Promise<DiffReport> {
	return reportOrFail(reportRequested(params))
}

/** What refuses the report of that update: the error, else undefined. */
export async function reportRefusal(params: UpdateParams): Promise<DialecteError | undefined> {
	return reportRequested(params).then(
		() => undefined,
		(error: unknown) => toDialecteError(error),
	)
}

async function reportRequested(params: UpdateParams): Promise<DiffReport> {
	const { target, sourceQuery, options } = params
	const iedRef = await onlyIed({ sourceQuery })
	const anchor = await projectRoot(target.query)
	return target.query.lifecycle.report({
		verb: 'ied',
		sourceQuery,
		ref: iedRef,
		anchor,
		targetInstance: BAY1_P1,
		...options,
	})
}

/** The update of BAY1_P1 from the case's ICD, with the report made and every group accepted. */
export async function updateAcceptingEveryGroup(params: UpdateParams): Promise<void> {
	return updateDeciding({ ...params, decide: acceptsEveryGroup })
}

/** The update of BAY1_P1 from the case's ICD, with the report made and the groups decided as `decide` says. */
export async function updateDeciding(
	params: UpdateParams & { decide: GroupDecider },
): Promise<void> {
	const { target, sourceQuery, options, decide } = params
	const iedRef = await onlyIed({ sourceQuery })
	const anchor = await projectRoot(target.query)
	const report = await reportOfTheUpdate(params)
	const updateParams = {
		sourceQuery,
		iedRef,
		anchor,
		fileType: 'ICD',
		targetInstance: BAY1_P1,
		report,
		decisions: decisionsOf({ report, decide }),
		...options,
	} as const
	await target
		.transaction(async function updateTheIed(tx) {
			await tx.lifecycle.update.ied(updateParams)
		})
		.catch(function refused(error: unknown): never {
			return expect.fail(`the update was refused: ${String(error)}`)
		})
}

export function acceptsEveryGroup(): 'accept' {
	return 'accept'
}

/** Every group accepted but the ones that are a connection of their own. */
export function skipsConnectionGroups(group: DecisionGroup): 'accept' | 'skip' {
	return group.primary.tagName === 'ConnectedAP' ? 'skip' : 'accept'
}

/** Every group accepted but the IED's own. */
export function skipsTheIedGroup(group: DecisionGroup): 'accept' | 'skip' {
	return group.primary.tagName === 'IED' ? 'skip' : 'accept'
}

/** Every group accepted but the ones that add an access point. */
export function skipsAccessPointGroups(group: DecisionGroup): 'accept' | 'skip' {
	return group.primary.tagName === 'AccessPoint' ? 'skip' : 'accept'
}

function decisionsOf(params: { report: DiffReport; decide: GroupDecider }): DecisionMap {
	const { report, decide } = params
	return new Map(
		report.instances
			.flatMap((instance) => instance.groups)
			.map((group) => [group.id, decide(group)] as const),
	)
}

/**
 * What the report lists of the IED's connections that the update adds, by the access point each one connects and
 * where it is listed: a group of its own (told by its primary, its change and its suggested action), or a companion
 * of the IED's group. Sorted.
 */
export async function listedConnections(params: {
	report: DiffReport
	sourceQuery: Core.Query<Config>
}): Promise<string[]> {
	const { report, sourceQuery } = params
	const sourceNames = await connectionNames(sourceQuery)
	const found = report.instances
		.flatMap((instance) => instance.groups)
		.flatMap(function connectionsOfGroup(group) {
			// a group's companions are changed nodes of the primary's own tree too: each connection counts once
			const nodes = new Set([group.primary, ...group.companions].flatMap(addedConnections))
			return [...nodes].map((node) => ({ group, node }))
		})
	const listed = found.map(function describeListed({ group, node }) {
		const where =
			group.primary.tagName === 'IED'
				? 'a companion of the IED group'
				: `a group of its own (${group.primary.tagName} ${group.change}, suggested ${group.suggestedAction})`
		return `${sourceNames.get(node.sourceRef?.id ?? '')?.apName} in ${where}`
	})
	return listed.sort()
}

/** The added `ConnectedAP` nodes of a tree. */
function addedConnections(node: DiffNode): DiffNode[] {
	const own = node.tagName === 'ConnectedAP' && node.change === 'added' ? [node] : []
	return [...own, ...node.children.flatMap(addedConnections)]
}

/**
 * The `connection-landing-ignored` warnings of a report, as `<option>: <access point>` of the project's connection and
 * of the source's.
 */
export async function ignoredLandings(params: {
	report: DiffReport
	sourceQuery: Core.Query<Config>
	targetQuery: Core.Query<Config>
}): Promise<string[]> {
	const { report, sourceQuery, targetQuery } = params
	const warnings = (report.warnings ?? []).flatMap((warning) =>
		warning.code === 'connection-landing-ignored' ? [warning] : [],
	)
	const projectNames = await connectionNames(targetQuery)
	const sourceNames = await connectionNames(sourceQuery)
	return warnings.map(function describeIgnored(warning) {
		const project = projectNames.get(warning.connection.id ?? '')
		const source = sourceNames.get(warning.source.id ?? '')
		return `${warning.option} (${warning.reason}): ${project?.apName} of ${project?.iedName}, source ${source?.apName}`
	})
}

/** The case's choices as the verb takes them: source connection ids landed on a project subnetwork, or left out. */
export async function sourceChoices(params: {
	sourceQuery: Core.Query<Config>
	targetQuery: Core.Query<Config>
	choices: LandingChoices
}) {
	const { sourceQuery, targetQuery, choices } = params
	const connectionIds = await sourceConnectionIds({ sourceQuery })
	const subNetworks = await projectSubNetworks({ targetQuery })
	const landed = new Map<string, ConnectionLanding>(
		Object.entries(choices.landedOn ?? {}).map(([apName, subNetworkName]) => [
			connectionIds.get(apName) ?? expect.fail(`the source holds no connection of ${apName}`),
			{
				existing:
					subNetworks.get(subNetworkName) ?? expect.fail(`the project holds no ${subNetworkName}`),
			},
		]),
	)
	const created = new Map<string, ConnectionLanding>(
		Object.entries(choices.created ?? {}).map(([apName, name]) => [
			connectionIds.get(apName) ?? expect.fail(`the source holds no connection of ${apName}`),
			{ create: { name } },
		]),
	)
	const leftOut = new Set([
		...(choices.unknownLeftOut ?? []),
		...(choices.leftOut ?? []).map(
			(apName) =>
				connectionIds.get(apName) ?? expect.fail(`the source holds no connection of ${apName}`),
		),
	])
	return { connectionLandings: new Map([...landed, ...created]), leftOut }
}

/**
 * The source's `ConnectedAP` record ids, by access point name, and by `apName@subnetwork` for the one on that subnetwork
 * (an access point connected twice is picked by it).
 */
async function sourceConnectionIds(params: {
	sourceQuery: Core.Query<Config>
}): Promise<Map<string, string>> {
	const connections = await params.sourceQuery.getRecordsByTagName('ConnectedAP')
	const subNetworks = await params.sourceQuery.getRecordsByTagName('SubNetwork')
	const names = new Map(
		subNetworks.map((record) => [record.id, readAttribute({ record, name: 'name' }) ?? '']),
	)
	return new Map(
		connections.flatMap((record) => {
			const apName = readAttribute({ record, name: 'apName' }) ?? ''
			return [
				[apName, record.id],
				[`${apName}@${names.get(record.parent?.id ?? '') ?? ''}`, record.id],
			] as const
		}),
	)
}

/** The project's `SubNetwork` refs, by name. */
async function projectSubNetworks(params: {
	targetQuery: Core.Query<Config>
}): Promise<Map<string, Scl.Ref<'SubNetwork'>>> {
	const subNetworks = await params.targetQuery.getRecordsByTagName('SubNetwork')
	return new Map(
		subNetworks.map((record) => [
			readAttribute({ record, name: 'name' }) ?? '',
			{ tagName: 'SubNetwork', id: record.id } as const,
		]),
	)
}

/** The `apName` and `iedName` of a document's connections, by record id. */
async function connectionNames(
	query: Core.Query<Config>,
): Promise<Map<string, { apName: string | undefined; iedName: string | undefined }>> {
	const records = await query.getRecordsByTagName('ConnectedAP')
	return new Map(
		records.map((record) => [
			record.id,
			{
				apName: readAttribute({ record, name: 'apName' }),
				iedName: readAttribute({ record, name: 'iedName' }),
			},
		]),
	)
}

/**
 * What the report lists the Communication companion of the IED's group adding, as `<subnetwork> > <access point> > GSE <control
 * block>`: the topmost added node of each connection, named by the project's subnetwork and connection it sits
 * in. Sorted.
 */
export async function listedAdditions(params: {
	report: DiffReport
	sourceQuery: Core.Query<Config>
	targetQuery: Core.Query<Config>
}): Promise<string[]> {
	const { report, sourceQuery, targetQuery } = params
	const projectNames = await connectionNames(targetQuery)
	const sourceNames = await connectionNames(sourceQuery)
	const subNetworks = await subNetworkNames(targetQuery)
	const sourceCbNames = await cbNames(sourceQuery)
	const projectCbNames = await cbNames(targetQuery)
	const sourceSubNetworks = await subNetworkNames(sourceQuery)
	const companions = report.instances
		.flatMap((instance) => instance.groups)
		.filter((group) => group.primary.tagName === 'IED')
		.flatMap((group) => group.companions)
		.filter((node) => node.tagName === 'Communication')
	function nameOfNode(node: DiffNode): string {
		const id = (node.instanceRef ?? node.sourceRef)?.id ?? ''
		if (node.tagName === 'SubNetwork')
			return (node.instanceRef ? subNetworks : sourceSubNetworks).get(id) ?? '?'
		if (node.tagName === 'ConnectedAP')
			return (node.instanceRef ? projectNames : sourceNames).get(id)?.apName ?? '?'
		if (node.tagName === 'GSE')
			return `GSE ${(node.sourceRef ? sourceCbNames : projectCbNames).get((node.instanceRef ?? node.sourceRef)?.id ?? '') ?? '?'}`
		return node.tagName
	}
	return companions
		.flatMap((communication) => communication.children.flatMap(addedBelow))
		.map((path) => path.map(nameOfNode).join(' > '))
		.sort()
}

/** The paths (root first) of the topmost added nodes of a tree, an added node being the end of its path. */
function addedBelow(node: DiffNode): DiffNode[][] {
	if (node.change === 'added') return [[node]]
	return node.children.flatMap((child) => addedBelow(child).map((path) => [node, ...path]))
}

/** The `name` of a document's subnetworks, by record id. */
async function subNetworkNames(query: Core.Query<Config>): Promise<Map<string, string>> {
	const records = await query.getRecordsByTagName('SubNetwork')
	return new Map(
		records.map((record) => [record.id, readAttribute({ record, name: 'name' }) ?? '']),
	)
}

/** The `cbName` of a document's `GSE`s, by record id. */
async function cbNames(query: Core.Query<Config>): Promise<Map<string, string>> {
	const records = await query.getRecordsByTagName('GSE')
	return new Map(
		records.map((record) => [record.id, readAttribute({ record, name: 'cbName' }) ?? '']),
	)
}
