import { expect } from 'vitest'

import {
	importSource,
	onlyIed,
	projectRoot,
} from '@/v2019C1/extensions/lifecycle/apply/ied-placement-test-steps'

import type { ForkCase, OwnershipCase } from './change-ownership.test-cases.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { ChangeOwnership } from '@/v2019C1/extensions/lifecycle/engine/change-ownership.types'
import type { DiffNode, DiffReport } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'
import type * as Core from '@dialecte/core'

/** The act of an ownership case: the report of the update, its groups and its changed nodes, each with its ownership. */
export async function assertOwnership(params: SclTest.ActParams<OwnershipCase>): Promise<void> {
	const { project, target, testCase } = params
	if (!target) throw new Error('target required')
	const report = await updateReport({ project, target, testCase })
	expect(listGroups({ report })).toEqual(sorted(testCase.expected))
	expect(listNodes({ report })).toEqual(testCase.expectedNodes)
}

/** Every group of the report (`<change> <tag>`) with its ownership, sorted: a wrongly owned extra group shows. */
export function listGroups(params: { report: DiffReport }): string[] {
	const listed = params.report.instances
		.flatMap((instance) => instance.groups)
		.map(
			(group) => `${group.change} ${group.primary.tagName}: ${describeOwnership(group.ownership)}`,
		)
	return sorted(listed)
}

/** The lines in order. */
export function sorted(lines: readonly string[]): string[] {
	return [...lines].sort()
}

/** The report of the update of the project's IED the case names, from the case's source file. */
export async function updateReport(params: {
	project: SclTest.ActParams<OwnershipCase>['project']
	target: NonNullable<SclTest.ActParams<OwnershipCase>['target']>
	testCase: OwnershipCase
}): Promise<DiffReport> {
	const { project, target, testCase } = params
	const sourceQuery = await importSource({
		project,
		xml: testCase.sourceXml,
		fileName: testCase.sourceFileName,
	})
	const ref = testCase.sourceIed
		? await iedNamed({ query: sourceQuery, name: testCase.sourceIed })
		: await onlyIed({ sourceQuery })
	const targetInstance = await iedOf({ query: target.query, updates: testCase.updates })
	const anchor = await projectRoot(target.query)
	return target.query.lifecycle.report({ verb: 'ied', sourceQuery, ref, anchor, targetInstance })
}

/** The report of a fork of another version of an open file, both imported into the project. */
export async function forkReport(params: {
	project: SclTest.ActParams<ForkCase>['project']
	testCase: ForkCase
}): Promise<DiffReport> {
	const { project, testCase } = params
	const opened = await project.importFile(
		new File([testCase.targetXml ?? ''], 'BCU1.isd', { type: 'text/xml' }),
	)
	const open = project.openDocument(opened.documentId)
	const sourceQuery = await importSource({
		project,
		xml: testCase.sourceXml,
		fileName: 'BCU1.icd',
	})
	const ref = await iedNamed({ query: sourceQuery, name: testCase.sourceIed })
	const anchor = await projectRoot(open.query)
	return open.query.lifecycle.report({ verb: 'ied', scenario: 'fork', sourceQuery, ref, anchor })
}

/** Every changed node of the report that carries an ownership (`<change> <tag>: <ownership>`), sorted. */
export function listNodes(params: { report: DiffReport }): string[] {
	return sorted(
		params.report.instances
			.flatMap((instance) => changedNodes({ node: instance.tree }))
			.filter((node) => node.ownership)
			.map((node) => `${node.change} ${node.tagName}: ${describeOwnership(node.ownership)}`),
	)
}

/** What carries an ownership in a report: its groups, and the changed nodes of its trees. */
export function ownedIn(params: { report: DiffReport }): unknown[] {
	const { report } = params
	return [
		...report.instances.flatMap((instance) => instance.groups).filter((group) => group.ownership),
		...report.instances
			.flatMap((instance) => changedNodes({ node: instance.tree }))
			.filter((node) => node.ownership),
	]
}

/** The nodes of a tree that changed. */
function changedNodes(params: { node: DiffNode }): DiffNode[] {
	const { node } = params
	return [
		...(node.change === 'unchanged' ? [] : [node]),
		...node.children.flatMap((child) => changedNodes({ node: child })),
	]
}

/** `<owners joined by +>` and, when flagged, `! <flags joined by comma>`; `none` for a change that carries none. */
export function describeOwnership(ownership: ChangeOwnership | undefined): string {
	if (!ownership) return 'none'
	const flags = ownership.iedToolMayNot?.length ? ` ! ${ownership.iedToolMayNot.join(',')}` : ''
	return `${ownership.owners.join('+')}${flags}`
}

/** The IED of a document named so. */
export async function iedNamed(params: {
	query: Core.Query<Config>
	name: string
}): Promise<Scl.Ref<'IED'>> {
	const [ied] = await params.query.findByAttributes({
		tagName: 'IED',
		attributes: { name: params.name },
	})
	if (!ied) throw new Error(`no IED ${params.name}`)
	return { tagName: 'IED', id: ied.id }
}

/** The project's IED the update starts from: by name, else the record id. */
async function iedOf(params: {
	query: Core.Query<Config>
	updates: string
}): Promise<Scl.Ref<'IED'>> {
	const [ied] = await params.query.findByAttributes({
		tagName: 'IED',
		attributes: { name: params.updates },
	})
	return { tagName: 'IED', id: ied?.id ?? params.updates }
}
