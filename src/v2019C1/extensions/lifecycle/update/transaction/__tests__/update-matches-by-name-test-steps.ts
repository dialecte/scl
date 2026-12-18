import { toDialecteError } from '@dialecte/core'

import { allGroups } from '@/v2019C1/extensions/lifecycle/engine/diff'
import { readAttribute } from '@/v2019C1/helpers'
import { createSclTestProject } from '@/v2019C1/test'

import type {
	ReadMapping,
	UpdateParams,
	UpdateRead,
} from './update-matches-by-name-test-steps.types'
import type { DiffReport } from '@/v2019C1/extensions/lifecycle/engine/diff.types'

/** The groups of a report, `<change> <tag>`, sorted. */
function groupsOf(report: DiffReport): string[] {
	return allGroups(report)
		.map((group) => `${group.primary.change} ${group.primary.tagName}`)
		.sort()
}

/** Every mapping of a report, its instances' included, as a case reads it. */
export function mappingsOf(report: DiffReport): ReadMapping[] {
	return [...report.mappings, ...report.instances.flatMap((instance) => instance.mappings)].map(
		(mapping) => ({
			tagName: mapping.tagName,
			kind: String(mapping.kind),
			reason: String(mapping.reason),
		}),
	)
}

/**
 * Places the template's application at the project's substation (an instantiation, or a fork), lets the case edit the
 * project and the template, then reports the same scenario again, applies it and reports a third time: what a user
 * sees updating an application from a newer revision of the file it was placed from.
 *
 * Not `updateApplicationFromSameFile` nor `updateFromSameFile`: those read the links to the categories and the
 * placeholders and return neither the report's mappings nor the project's roles, and the first takes no fork.
 */
export async function updateFromTheSameTemplate(params: UpdateParams): Promise<UpdateRead> {
	const { sourceXml, targetXml, editProject, editTemplate, mappings, placementMappings, decide } =
		params
	const scenario = params.scenario ?? 'template'
	const { project, source, target } = await createSclTestProject({
		sourceXml,
		targetXml,
		allowIncoherentReferences: 'the cases leave out what a link names',
	})
	if (!target) throw new Error('target required')
	const lifecycle =
		params.verb === 'ssd'
			? ({
					verb: 'ssd',
					sourceQuery: source.document.query,
					ref: { tagName: 'Substation', id: 'substation' },
					anchor: { tagName: 'VoltageLevel', id: 'level' },
				} as const)
			: ({
					verb: 'asd',
					sourceQuery: source.document.query,
					ref: { tagName: 'Application', id: 'application' },
					anchor: { tagName: 'Substation', id: 'substation' },
				} as const)
	const placing = scenario === 'fork' ? 'fork' : 'instantiate'
	const placement = await target.document.query.lifecycle.report({
		...lifecycle,
		scenario: placing,
		resolution: { mappings: placementMappings },
	})
	await target.document.transaction(async function place(tx) {
		await tx.lifecycle.apply({
			...lifecycle,
			scenario: placing,
			report: placement,
			resolution: { decisions: new Map(), mappings: placementMappings },
		})
	})
	if (editProject) {
		await target.document.transaction(async function editTheProject(tx) {
			await editProject({ query: target.document.query, tx })
		})
	}
	if (editTemplate) {
		await source.document.transaction(async function editTheTemplate(tx) {
			await editTemplate({ query: source.document.query, tx })
		})
	}

	const read: UpdateRead = {
		groups: [],
		mappings: [],
		secondGroups: [],
		operations: 0,
		error: undefined,
		roleNames: [],
	}
	try {
		const report = await target.document.query.lifecycle.report({
			...lifecycle,
			scenario,
			resolution: { mappings },
		})
		read.groups = groupsOf(report)
		read.mappings = mappingsOf(report)
		await target.document.transaction(async function applyReport(tx) {
			await tx.lifecycle.apply({
				...lifecycle,
				scenario,
				report,
				resolution: { decisions: decide?.(report) ?? new Map(), mappings },
			})
			read.operations = tx.getStagedOperations().length
		})
		const again = await target.document.query.lifecycle.report({
			...lifecycle,
			scenario,
			resolution: { mappings },
		})
		read.secondGroups = groupsOf(again)
	} catch (caught) {
		read.error = toDialecteError(caught)?.code ?? String(caught)
	}
	const applications = await target.document.query.getRecordsByTagName('Application')
	const roles = await target.document.query.getRecordsByTagName('FunctionRole')
	const ancestries = await target.document.query.any.findAncestorsOfEach(roles)
	const placed = new Set(
		applications
			.filter(
				(application) =>
					readAttribute({ record: application, name: 'name', defaults: 'none' }) === 'HMI',
			)
			.map((application) => application.id),
	)
	read.roleNames = roles
		.filter((_, index) => (ancestries[index] ?? []).some((ancestor) => placed.has(ancestor.id)))
		.map((role) => readAttribute({ record: role, name: 'name', defaults: 'none' }))
	void project
	return read
}
