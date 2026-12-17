import { toDialecteError } from '@dialecte/core'
import { expect } from 'vitest'

import { allGroups } from '@/v2019C1/extensions/lifecycle/engine/diff'
import { readAttribute } from '@/v2019C1/helpers'
import { createSclTestProject } from '@/v2019C1/test'

import type {
	ApplicationUpdate,
	ForkedApplication,
	UpdateApplicationParams,
} from './category-links-test-steps.types'
import type { Config } from '@/v2019C1/config'
import type { DiffReport } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type * as Core from '@dialecte/core'
import type { AnyTrackedRecord } from '@dialecte/core'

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

/** The `FunctionCategory` each category or sub-category carrying one of the uuids sits in or is, by uuid. */
async function rootCategoriesOf(params: {
	query: Core.Query<Config>
	uuids: string[]
}): Promise<Map<string, AnyTrackedRecord>> {
	const { query, uuids } = params
	if (uuids.length === 0) return new Map()
	const [categories, subCategories] = await Promise.all(
		['FunctionCategory', 'SubCategory'].map((tagName) =>
			query.any.findByAttributes({ tagName, attributes: { uuid: uuids } }),
		),
	)
	const found = [...(categories ?? []), ...(subCategories ?? [])]
	const ancestries = await query.any.findAncestorsOfEach(found)
	return new Map(
		found.flatMap((record, index) => {
			const root =
				record.tagName === 'FunctionCategory'
					? record
					: (ancestries[index] ?? []).find((ancestor) => ancestor.tagName === 'FunctionCategory')
			return root
				? [[readAttribute({ record, name: 'uuid', defaults: 'none' }), root] as const]
				: []
		}),
	)
}

/** The uuid every link of a document names. */
async function linkedUuidsIn(query: Core.Query<Config>): Promise<string[]> {
	const links = await query.getRecordsByTagName('FunctionCategoryRef')
	const attributes = await Promise.all(links.map((link) => query.any.getAttributes(link)))
	return [...new Set(attributes.map((link) => String(link.functionCategoryUuid)))]
}

/**
 * The name of the project category the report maps each category a link of the template names onto: for a link to a
 * sub-category, the category it sits in, the report mapping categories.
 */
async function mappedNamesOf(params: {
	report: DiffReport
	sourceQuery: Core.Query<Config>
	targetQuery: Core.Query<Config>
}): Promise<string[]> {
	const { report, sourceQuery, targetQuery } = params
	const linkedUuids = await linkedUuidsIn(sourceQuery)
	const roots = await rootCategoriesOf({ query: sourceQuery, uuids: linkedUuids })
	const linkedIds = new Set([...roots.values()].map((root) => root.id))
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

/** The name of the category each link of the project names, or the category holding the sub-category it names. */
async function linkedRootNamesOf(query: Core.Query<Config>): Promise<string[]> {
	const linkedUuids = await linkedUuidsIn(query)
	const roots = await rootCategoriesOf({ query, uuids: linkedUuids })
	return [
		...new Set(
			[...roots.values()].map((root) =>
				readAttribute({ record: root, name: 'name', defaults: 'none' }),
			),
		),
	]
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
					anchor: params.anchor ?? { tagName: 'Substation', id: 'substation' },
				} as const)
	let placed: DiffReport | undefined
	for (const anchor of params.placeAt ?? [placement.anchor]) {
		const placingAt = { ...placement, anchor }
		const report = await targetDocument.query.lifecycle.report({
			...placingAt,
			scenario: 'instantiate',
			resolution: { mappings: placementMappings },
		})
		placed ??= report
		await targetDocument.transaction(async function place(tx) {
			await tx.lifecycle.apply({
				...placingAt,
				scenario: 'instantiate',
				report,
				resolution: { decisions: new Map(), mappings: placementMappings },
			})
		})
	}
	if (!placed) throw new Error('nothing placed')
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
	let linkDependencies: string[][] = []
	let updateMappedNames: string[] = []
	let operations = 0
	let error: string | undefined
	let errorCode: string | undefined
	if (!params.placeOnly) {
		try {
			const report = await targetDocument.query.lifecycle.report({
				...placement,
				scenario: 'template',
				resolution: { mappings: updateMappings },
			})
			groups = allGroups(report).map((group) => `${group.primary.change} ${group.primary.tagName}`)
			warnings = (report.warnings ?? []).map((warning) => warning.code)
			linkDependencies = allGroups(report)
				.filter(
					(group) => group.change === 'added' && group.primary.tagName === 'FunctionCategoryRef',
				)
				.map((group) => group.dependsOn)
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
					resolution: { decisions: params.decide?.(report) ?? new Map(), mappings: updateMappings },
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
			errorCode = toDialecteError(caught)?.code
		}
	}
	const after = await exportOf()
	return {
		placedLinks: linkNamesOf(placedXml),
		placedMappedNames,
		groups,
		linkDependencies,
		warnings,
		updateMappedNames,
		secondGroups,
		operations,
		error,
		errorCode,
		linkedRootNames: await linkedRootNamesOf(targetDocument.query),
		links: linkNamesOf(after),
		danglingLinks: uuidsNamingNoCategoryIn(after),
		unchanged: after === before,
	}
}

/**
 * Forks the template's application into the project's substation twice in a row, each fork reported and applied as
 * one: what the groups, the links and the links naming nothing are after each.
 */
export async function forkApplicationTwice(params: {
	sourceXml: string
	targetXml: string
}): Promise<ForkedApplication[]> {
	const { project, source, target } = await createSclTestProject({
		sourceXml: params.sourceXml,
		targetXml: params.targetXml,
		allowIncoherentReferences: 'a link names the category the case leaves out',
	})
	if (!target) throw new Error('target required')
	const fork = {
		verb: 'asd',
		sourceQuery: source.document.query,
		ref: { tagName: 'Application', id: 'application' },
		anchor: { tagName: 'Substation', id: 'substation' },
		scenario: 'fork',
	} as const
	const forks: ForkedApplication[] = []
	for (let count = 0; count < 2; count++) {
		const report = await target.document.query.lifecycle.report(fork)
		await target.document.transaction(async function applyFork(tx) {
			await tx.lifecycle.apply({
				...fork,
				report,
				resolution: { decisions: new Map() },
			})
		})
		const exported = await project.export({ documentId: target.document.documentId, indent: false })
		const xml = await exported.file.text()
		forks.push({
			groups: allGroups(report).map((group) => `${group.primary.change} ${group.primary.tagName}`),
			links: linkNamesOf(xml),
			danglingLinks: uuidsNamingNoCategoryIn(xml),
		})
	}
	return forks
}

/** The categories the report maps the template's linked categories onto are those the project's links name or sit in. */
export function expectMappedAsLinked(update: ApplicationUpdate): void {
	expect(update.updateMappedNames).not.toEqual([])
	expect(new Set(update.updateMappedNames)).toEqual(new Set(update.linkedRootNames))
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
	expectMappedAsLinked(update)
}
