import { expect } from 'vitest'

import { allGroups } from '@/v2019C1/extensions/lifecycle/engine/diff'
import { createSclTestProject } from '@/v2019C1/test'

import type { ApplicationUpdate, UpdateApplicationParams } from './category-links-test-steps.types'
import type { Config } from '@/v2019C1/config'
import type { DiffReport } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type * as Core from '@dialecte/core'

const CATEGORY_TAGS = /<[^>]*:(?:FunctionCategory|SubCategory) [^>]*>/g
const NOTHING = 'NOTHING'

/** The uuid and the name of every category and SubCategory of an export. */
function categoriesOf(xml: string): Map<string | undefined, string | undefined> {
	return new Map(
		[...xml.matchAll(CATEGORY_TAGS)].map((match) => [
			/ uuid="([^"]+)"/.exec(match[0])?.[1],
			/ name="([^"]+)"/.exec(match[0])?.[1],
		]),
	)
}

/** The uuid every link of an export names. */
function linkedUuidsOf(xml: string): (string | undefined)[] {
	return [...xml.matchAll(/<[^>]*:FunctionCategoryRef [^>]*>/g)].map(
		(match) => /functionCategoryUuid="([^"]*)"/.exec(match[0])?.[1],
	)
}

/** The name of the category each link of an export names, `NOTHING` when it names none. */
function linkNamesOf(xml: string): string[] {
	const names = categoriesOf(xml)
	return linkedUuidsOf(xml).map((uuid) => names.get(uuid) ?? NOTHING)
}

/**
 * The uuids a link of an export names that no category or SubCategory of it holds: read from the exported text the
 * case asserts on, not from a document (the dataflow reader of dangling links takes an element's attributes).
 */
function uuidsNamingNoCategoryIn(xml: string): string[] {
	const names = categoriesOf(xml)
	return linkedUuidsOf(xml).filter((uuid): uuid is string => uuid !== undefined && !names.has(uuid))
}

/** The name of the project category the report maps each category a link of the template names onto. */
async function mappedNamesOf(params: {
	report: DiffReport
	sourceQuery: Core.Query<Config>
	targetQuery: Core.Query<Config>
}): Promise<string[]> {
	const { report, sourceQuery, targetQuery } = params
	const linkedIds = new Set<string>()
	for (const link of await sourceQuery.getRecordsByTagName('FunctionCategoryRef')) {
		const { functionCategoryUuid } = await sourceQuery.any.getAttributes(link)
		const categories = await sourceQuery.any.findByAttributes({
			tagName: 'FunctionCategory',
			attributes: { uuid: functionCategoryUuid },
		})
		for (const category of categories) linkedIds.add(category.id)
	}
	const mappings = [
		...report.mappings,
		...report.instances.flatMap((instance) => instance.mappings),
	]
	const names: string[] = []
	for (const mapping of mappings) {
		const existing =
			mapping.mapping && 'existing' in mapping.mapping ? mapping.mapping.existing : undefined
		if (mapping.tagName !== 'FunctionCategory' || !linkedIds.has(mapping.id) || !existing) continue
		const { name } = await targetQuery.any.getAttributes({
			tagName: 'FunctionCategory',
			id: existing.id,
		})
		names.push(String(name))
	}
	return names
}

/**
 * Places the template's application at the project's substation, lets the case edit either side, then reports and
 * applies an update from that same template: what a user gets from updating an application with the file it was
 * placed from, its links to the categories read before and after.
 */
export async function updateApplicationFromSameFile(
	params: UpdateApplicationParams,
): Promise<ApplicationUpdate> {
	const { sourceXml, targetXml, placementMappings, updateMappings, editProject, editTemplate } =
		params
	const { project, source, target } = await createSclTestProject({
		sourceXml,
		targetXml,
		allowIncoherentReferences: 'a link names the category the case leaves out',
		...(params.allowDanglingLink && {
			allowInvalidOutput: {
				reason: params.allowDanglingLink,
				violations: [{ check: 'references', code: 'dangling' }],
			},
		}),
	})
	if (!target) throw new Error('target required')
	const sourceDocument = source.document
	const targetDocument = target.document
	async function exportOf(): Promise<string> {
		const exported = await project.export({ documentId: targetDocument.documentId, indent: false })
		return exported.file.text()
	}

	const placement =
		params.verb === 'ssd'
			? ({
					verb: 'ssd',
					sourceQuery: sourceDocument.query,
					ref: { tagName: 'Substation', id: 'substation' },
					anchor: { tagName: 'VoltageLevel', id: 'level' },
				} as const)
			: ({
					verb: 'asd',
					sourceQuery: sourceDocument.query,
					ref: { tagName: 'Application', id: 'application' },
					anchor: { tagName: 'Substation', id: 'substation' },
				} as const)
	const placed = await targetDocument.query.lifecycle.report({
		...placement,
		scenario: 'instantiate',
		resolution: { mappings: placementMappings },
	})
	await targetDocument.transaction(async function place(tx) {
		await tx.lifecycle.apply({
			...placement,
			scenario: 'instantiate',
			report: placed,
			resolution: { decisions: new Map(), mappings: placementMappings },
		})
	})
	const placedXml = await exportOf()
	const placedMappedNames = await mappedNamesOf({
		report: placed,
		sourceQuery: sourceDocument.query,
		targetQuery: targetDocument.query,
	})
	if (editProject) {
		await targetDocument.transaction(async function editTheProject(tx) {
			await editProject({ query: targetDocument.query, tx })
		})
	}
	if (editTemplate) {
		await sourceDocument.transaction(async function editTheTemplate(tx) {
			await editTemplate({ query: sourceDocument.query, tx })
		})
	}
	const before = await exportOf()

	let groups: string[] = []
	let secondGroups: string[] = []
	let warnings: string[] = []
	let updateMappedNames: string[] = []
	let operations = 0
	let error: string | undefined
	if (!params.placeOnly) {
		try {
			const report = await targetDocument.query.lifecycle.report({
				...placement,
				scenario: 'template',
				resolution: { mappings: updateMappings },
			})
			groups = allGroups(report).map((group) => `${group.primary.change} ${group.primary.tagName}`)
			warnings = (report.warnings ?? []).map((warning) => warning.code)
			updateMappedNames = await mappedNamesOf({
				report,
				sourceQuery: sourceDocument.query,
				targetQuery: targetDocument.query,
			})
			await targetDocument.transaction(async function applyUpdate(tx) {
				await tx.lifecycle.apply({
					...placement,
					scenario: 'template',
					report,
					resolution: { decisions: new Map(), mappings: updateMappings },
				})
				operations = tx.getStagedOperations().length
			})
			const again = await targetDocument.query.lifecycle.report({
				...placement,
				scenario: 'template',
				resolution: { mappings: updateMappings },
			})
			secondGroups = allGroups(again).map(
				(group) => `${group.primary.change} ${group.primary.tagName}`,
			)
		} catch (caught) {
			error = caught instanceof Error ? caught.message : String(caught)
		}
	}
	const after = await exportOf()
	return {
		placedLinks: linkNamesOf(placedXml),
		placedMappedNames,
		groups,
		warnings,
		updateMappedNames,
		secondGroups,
		operations,
		error,
		links: linkNamesOf(after),
		danglingLinks: uuidsNamingNoCategoryIn(after),
		unchanged: after === before,
	}
}

/**
 * What an application update offers when the instance already holds the categories its links name: no group, no
 * operation, no warning, no change, no link naming nothing, a second update offering nothing, and every link naming
 * the category the report maps for it.
 */
export function expectLinksHeld(params: { update: ApplicationUpdate; links: string[] }): void {
	const { update, links } = params
	expect({
		groups: update.groups,
		operations: update.operations,
		warnings: update.warnings,
		error: update.error,
		unchanged: update.unchanged,
		danglingLinks: update.danglingLinks,
		secondGroups: update.secondGroups,
		links: update.links,
	}).toEqual({
		groups: [],
		operations: 0,
		warnings: [],
		error: undefined,
		unchanged: true,
		danglingLinks: [],
		secondGroups: [],
		links,
	})
	for (const name of new Set(update.updateMappedNames)) expect(update.links).toContain(name)
}
