import { toDialecteError } from '@dialecte/core'
import { toRef } from '@dialecte/core/helpers'
import { expect } from 'vitest'

import { allGroups } from '@/v2019C1/extensions/lifecycle/engine/diff'
import { readAttribute } from '@/v2019C1/helpers'
import { createSclTestProject } from '@/v2019C1/test'

import type { DocumentEdit } from './category-links-test-steps.types'
import type { OfferedMapping } from './update-matches-by-name-offers-steps.types'
import type {
	ElementRead,
	VerbName,
	VerbUpdate,
	VerbUpdateParams,
	WarningRead,
} from './update-matches-by-name-verbs-steps.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { DiffReport } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type {
	DecisionMapping,
	DecisionMappings,
} from '@/v2019C1/extensions/lifecycle/mapping/mapping.types'
import type { AnyRefOrRecord } from '@dialecte/core'
import type * as Core from '@dialecte/core'

/** The origin a template element of a case carries. */
export const ORIGIN_UUID = 'd0000000-0000-4000-8000-000000000400'

const MATCH_KIND = 'match'

/** The groups of a report, `<change> <tag>`, sorted. */
function groupsOf(report: DiffReport): string[] {
	return allGroups(report)
		.map((group) => `${group.primary.change} ${group.primary.tagName}`)
		.sort()
}

/** The match choices of a report, its instances' included. */
function offeredOf(report: DiffReport): OfferedMapping[] {
	return [...report.mappings, ...report.instances.flatMap((instance) => instance.mappings)]
		.filter((mapping) => String(mapping.kind) === MATCH_KIND)
		.map((mapping) => {
			const decided = mapping.mapping
			const existing = decided && 'existing' in decided ? decided.existing : undefined
			return {
				id: mapping.id,
				sourceId: mapping.sourceId,
				placedForId: mapping.placedFor?.id,
				tagName: mapping.tagName,
				kind: String(mapping.kind),
				reason: String(mapping.reason),
				ambiguous: mapping.ambiguous,
				locked: mapping.locked,
				canCreate: (mapping as { canCreate?: boolean }).canCreate,
				candidateIds: mapping.candidates.flatMap((candidate) =>
					candidate.ref.id ? [candidate.ref.id] : [],
				),
				landing: existing ? 'existing' : decided ? 'create' : 'none',
				existingId: existing?.id,
			}
		})
}

/** The warnings of a report. */
function warningsOf(report: DiffReport): WarningRead[] {
	return (report.warnings ?? []).map((warning) => {
		const reference = 'reference' in warning ? warning.reference : undefined
		return {
			code: warning.code,
			referenceId: reference && typeof reference !== 'string' ? reference.id : undefined,
			key: 'key' in warning && typeof warning.key === 'string' ? warning.key : undefined,
		}
	})
}

/** The elements of the watched tags: each tag is read once, with the ancestors of all its elements. */
async function readWatched(params: {
	query: Core.Query<Config>
	tags: readonly Scl.ElementsOf[]
}): Promise<ElementRead[]> {
	const reads: ElementRead[] = []
	for (const tagName of params.tags) {
		const records = await params.query.getRecordsByTagName(tagName)
		const ancestries = await params.query.any.findAncestorsOfEach(records)
		for (const [index, record] of records.entries()) {
			reads.push({
				id: record.id,
				tagName,
				name: readAttribute({ record, name: 'name', defaults: 'none' }),
				templateUuid: readAttribute({ record, name: 'templateUuid', defaults: 'none' }),
				originUuid: readAttribute({ record, name: 'originUuid', defaults: 'none' }),
				linkedUuid: readAttribute({ record, name: 'functionCategoryUuid', defaults: 'none' }),
				ancestors: (ancestries[index] ?? []).map((ancestor) => ({
					tagName: ancestor.tagName,
					id: ancestor.id,
					name: readAttribute({ record: ancestor, name: 'name', defaults: 'none' }),
				})),
			})
		}
	}
	return reads
}

/** Where each verb starts from in the template and where it lands in the project. */
function lifecycleOf(params: { verb: VerbName; sourceQuery: Core.Query<Config> }) {
	const { verb, sourceQuery } = params
	if (verb === 'fsd') {
		return {
			verb,
			sourceQuery,
			ref: { tagName: 'FunctionTemplate', id: 'function' },
			anchor: { tagName: 'Bay', id: 'bay' },
		} as const
	}
	if (verb === 'ssd') {
		return {
			verb,
			sourceQuery,
			ref: { tagName: 'Substation', id: 'substation' },
			anchor: { tagName: 'VoltageLevel', id: 'level' },
		} as const
	}
	return {
		verb,
		sourceQuery,
		ref: { tagName: 'Application', id: 'application' },
		anchor: { tagName: 'Substation', id: 'substation' },
	} as const
}

/**
 * Places the template with the verb, lets the case edit both sides, reports the update with no choice (what is
 * offered), then with the consumer's choices read from that offer, applies it, and reports again: what a consumer is
 * offered, told and written when a newer template adds an element the project already holds by name, in an
 * application, a function or a substation.
 */
export async function updateWithVerb(params: VerbUpdateParams): Promise<VerbUpdate> {
	const { verb, sourceXml, targetXml, editProject, editTemplate, watch, choose } = params
	const { source, target } = await createSclTestProject({
		sourceXml,
		targetXml,
		allowIncoherentReferences: 'the cases leave out what a link names',
	})
	if (!target) throw new Error('target required')
	const lifecycle = lifecycleOf({ verb, sourceQuery: source.document.query })
	const placement = await target.document.query.lifecycle.report({
		...lifecycle,
		scenario: 'instantiate',
	})
	await target.document.transaction(async function place(tx) {
		await tx.lifecycle.apply({
			...lifecycle,
			scenario: 'instantiate',
			report: placement,
			resolution: { decisions: new Map() },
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

	const read: VerbUpdate = {
		before: await readWatched({ query: target.document.query, tags: watch }),
		offered: [],
		offeredGroups: [],
		offeredWarnings: [],
		chosen: [],
		chosenGroups: [],
		operations: 0,
		after: [],
		againGroups: [],
		againOffered: [],
		error: undefined,
	}
	try {
		const offer = await target.document.query.lifecycle.report({
			...lifecycle,
			scenario: 'template',
		})
		read.offered = offeredOf(offer)
		read.offeredGroups = groupsOf(offer)
		read.offeredWarnings = warningsOf(offer)
		const mappings: DecisionMappings =
			choose?.({ offered: read.offered, before: read.before }) ?? new Map()
		const report = await target.document.query.lifecycle.report({
			...lifecycle,
			scenario: 'template',
			resolution: { mappings },
		})
		read.chosen = offeredOf(report)
		read.chosenGroups = groupsOf(report)
		await target.document.transaction(async function applyReport(tx) {
			await tx.lifecycle.apply({
				...lifecycle,
				scenario: 'template',
				report,
				resolution: { decisions: new Map(), mappings },
			})
			read.operations = tx.getStagedOperations().length
		})
		read.after = await readWatched({ query: target.document.query, tags: watch })
		// a consumer builds its choices from the report in front of it: the second report's own offers
		const afterOffer = await target.document.query.lifecycle.report({
			...lifecycle,
			scenario: 'template',
		})
		const againMappings: DecisionMappings =
			choose?.({ offered: offeredOf(afterOffer), before: read.after }) ?? new Map()
		const again = await target.document.query.lifecycle.report({
			...lifecycle,
			scenario: 'template',
			resolution: { mappings: againMappings },
		})
		read.againGroups = groupsOf(again)
		read.againOffered = offeredOf(again)
	} catch (caught) {
		read.error = toDialecteError(caught)?.code ?? String(caught)
	}
	return read
}

/** The elements of a tag a read holds, by name. */
export function namedIn(params: {
	reads: readonly ElementRead[]
	tagName: string
	name: string
}): ElementRead[] {
	return params.reads.filter((read) => read.tagName === params.tagName && read.name === params.name)
}

/**
 * What a match choice looks like when the project holds one element of the template's name: one choice, selected by
 * default on that element, no group adding the tag, and, once applied, that element alone carrying the template's
 * lineage.
 */
export function expectOneMatchByDefault(params: {
	update: VerbUpdate
	tagName: string
	name: string
	templateUuid: string
}): void {
	const { update, tagName, name, templateUuid } = params
	const [projectElement] = namedIn({ reads: update.before, tagName, name })
	expect(update.error).toBeUndefined()
	expect(projectElement?.templateUuid).toBe('')
	expect(update.offered).toHaveLength(1)
	expect(update.offered[0]).toMatchObject({
		tagName,
		kind: 'match',
		reason: 'name',
		ambiguous: false,
		locked: false,
		canCreate: true,
		landing: 'existing',
		existingId: projectElement?.id,
		candidateIds: [projectElement?.id],
	})
	expect(update.offeredGroups).not.toContain(`added ${tagName}`)
	const held = namedIn({ reads: update.after, tagName, name })
	expect(held).toHaveLength(1)
	expect(held[0]).toMatchObject({ id: projectElement?.id, templateUuid })
}

type Parent = Parameters<DocumentEdit>[0]
type Tx = Parent['tx']
type Query = Parent['query']

/** An element of the document found by tag and name: a placed container the case adds to. */
export async function findNamed(params: {
	query: Query
	tagName: 'Application' | 'Bay' | 'Function'
	name: string
}): Promise<AnyRefOrRecord> {
	const records = await params.query.getRecordsByTagName(params.tagName)
	const found = records.find(
		(record) => readAttribute({ record, name: 'name', defaults: 'none' }) === params.name,
	)
	if (!found) throw new Error(`no ${params.tagName} named ${params.name}`)
	return toRef(found)
}

/** Adds a child to an element, whatever its tag: the cases write what the typed overloads cannot name. */
export async function addUnder(params: {
	tx: Tx
	parent: AnyRefOrRecord
	tagName: string
	attributes: Record<string, string>
}): Promise<AnyRefOrRecord> {
	const added = await params.tx.addChild(
		params.parent as never,
		{ tagName: params.tagName, attributes: params.attributes } as never,
	)
	return added as AnyRefOrRecord
}

/** A role with its content, holding a link to a category when it is given one. */
export async function addRole(params: {
	tx: Tx
	parent: AnyRefOrRecord
	name: string
	uuid?: string
	link?: { functionCategory: string; functionCategoryUuid: string }
}): Promise<void> {
	const { tx, parent, name, uuid, link } = params
	const role = await addUnder({
		tx,
		parent,
		tagName: 'FunctionRole',
		attributes: { name, ...(uuid && { uuid, originUuid: ORIGIN_UUID }) },
	})
	const content = await addUnder({
		tx,
		parent: role,
		tagName: 'FunctionRoleContent',
		attributes: {},
	})
	if (link)
		await addUnder({ tx, parent: content, tagName: 'FunctionCategoryRef', attributes: link })
}

/** A group of variants of the given names, the lineage given to each when `lineage` says so. */
export async function addVariantGroup(params: {
	tx: Tx
	parent: AnyRefOrRecord
	lineage: boolean
}): Promise<void> {
	const { tx, parent, lineage } = params
	const group = await addUnder({
		tx,
		parent,
		tagName: 'FunctionalVariantGroup',
		attributes: {
			name: 'GROUP',
			...(lineage && { uuid: 'a0000000-0000-4000-8000-000000000500', originUuid: ORIGIN_UUID }),
		},
	})
	for (const [name, uuid] of [
		['A', 'a0000000-0000-4000-8000-000000000501'],
		['B', 'a0000000-0000-4000-8000-000000000502'],
	] as const) {
		await addUnder({
			tx,
			parent: group,
			tagName: 'FunctionalVariant',
			attributes: { name, ...(lineage && { uuid, originUuid: ORIGIN_UUID }) },
		})
	}
}

/** The consumer picks the project element for the choice offered for the named element, and declines the others. */
export function pickOnlyThe(params: {
	tagName: string
	name: string
}): NonNullable<VerbUpdateParams['choose']> {
	return function choose({ offered, before }) {
		const decisions = new Map<string, DecisionMapping>()
		for (const choice of offered) {
			const candidate = before.find((element) => element.id === choice.candidateIds[0])
			decisions.set(
				choice.id,
				candidate?.name === params.name
					? { existing: { tagName: params.tagName, id: candidate.id } as never }
					: { create: {} },
			)
		}
		return decisions
	}
}
