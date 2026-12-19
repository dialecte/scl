import { toDialecteError } from '@dialecte/core'
import { toRef } from '@dialecte/core/helpers'

import { DEFINITION } from '@/v2019C1/definition/definition.generated'
import { SCL_ERRORS } from '@/v2019C1/errors'
import { readAttribute } from '@/v2019C1/helpers'
import { createSclTestProject } from '@/v2019C1/test'

import type { DocumentEdit } from './category-links-test-steps.types'
import type {
	HeldElement,
	RefusalStage,
	RefusedUpdate,
	RefusedUpdateParams,
} from './update-matches-by-name-candidates-steps.types'
import type { OfferedMapping } from './update-matches-by-name-offers-steps.types'
import type { VerbName } from './update-matches-by-name-verbs-steps.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { DiffReport } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { DecisionMappings } from '@/v2019C1/extensions/lifecycle/mapping/mapping.types'
import type { AnyRefOrRecord } from '@dialecte/core'
import type * as Core from '@dialecte/core'

/** The codes of the refusals the cases expect, read from the catalogue. */
export const REFUSAL_CODES = {
	undecided: SCL_ERRORS.MAPPING_UNDECIDED.code,
	notACandidate: SCL_ERRORS.MAPPING_CHOICE_NOT_A_CANDIDATE.code,
	unknown: SCL_ERRORS.MAPPING_CHOICE_UNKNOWN.code,
} as const

const MATCH_KIND = 'match'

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

/** The elements of the watched tags, one read per tag. */
async function holdingOf(params: {
	query: Core.Query<Config>
	tags: readonly Scl.ElementsOf[]
}): Promise<HeldElement[]> {
	const held: HeldElement[] = []
	for (const tagName of params.tags) {
		const records = await params.query.getRecordsByTagName(tagName)
		for (const record of records) {
			held.push({
				id: record.id,
				tagName,
				name: readAttribute({ record, name: 'name', defaults: 'none' }),
				templateUuid: readAttribute({ record, name: 'templateUuid', defaults: 'none' }),
				originUuid: readAttribute({ record, name: 'originUuid', defaults: 'none' }),
			})
		}
	}
	return held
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
 * Places the template, lets the case edit both sides, reports the update with no choice, then tries the consumer's
 * choices: the report built with them, then the apply, each refusal caught with where it was raised. Reads the project
 * before and after, and how many operations the apply had staged when it refused: what a consumer is told, and what
 * stays written, when its choices cannot be honoured.
 */
export async function updateRefused(params: RefusedUpdateParams): Promise<RefusedUpdate> {
	const { verb, sourceXml, targetXml, editProject, editTemplate, watch, choose } = params
	const { source, target } = await createSclTestProject({
		sourceXml,
		targetXml,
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

	const read: RefusedUpdate = {
		before: await holdingOf({ query: target.document.query, tags: watch }),
		offered: [],
		needsDecisions: false,
		chosen: [],
		error: undefined,
		stage: undefined,
		stagedWhenRefused: undefined,
		after: [],
	}
	let stage: RefusalStage = 'report'
	try {
		const offer = await target.document.query.lifecycle.report({
			...lifecycle,
			scenario: 'template',
		})
		read.offered = offeredOf(offer)
		read.needsDecisions = offer.needsDecisions
		const mappings: DecisionMappings =
			choose?.({ offered: read.offered, before: toElementReads(read.before) }) ?? new Map()
		const report = await target.document.query.lifecycle.report({
			...lifecycle,
			scenario: 'template',
			resolution: { mappings },
		})
		read.chosen = offeredOf(report)
		stage = 'apply'
		await target.document.transaction(async function applyReport(tx) {
			try {
				await tx.lifecycle.apply({
					...lifecycle,
					scenario: 'template',
					report,
					resolution: { decisions: new Map(), mappings },
				})
			} catch (caught) {
				read.stagedWhenRefused = tx.getStagedOperations().length
				throw caught
			}
		})
	} catch (caught) {
		read.error = toDialecteError(caught)?.code ?? String(caught)
		read.stage = stage
	}
	read.after = await holdingOf({ query: target.document.query, tags: watch })
	return read
}

/** The held elements as the `choose` callback of an update reads them (no ancestry: a refusal case needs none). */
function toElementReads(held: readonly HeldElement[]) {
	return held.map((element) => ({ ...element, linkedUuid: '', ancestors: [] }))
}

type Parent = Parameters<DocumentEdit>[0]

/** An element of the document found by tag and name. */
async function findNamedElement(params: {
	query: Parent['query']
	tagName: Scl.ElementsOf
	name: string
}): Promise<AnyRefOrRecord> {
	const records = await params.query.getRecordsByTagName(params.tagName)
	const found = records.find(
		(record) => readAttribute({ record, name: 'name', defaults: 'none' }) === params.name,
	)
	if (!found) throw new Error(`no ${params.tagName} named ${params.name}`)
	return toRef(found)
}

/** Adds one child to an element, whatever its tag. */
async function addChildOf(params: {
	tx: Parent['tx']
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

/** One element a case adds: its tag, name, the lineage uuid it carries (the template's only) and what it holds. */
export type Made = {
	tagName: string
	name: string
	uuid?: string
	originUuid?: string
	/** Other attributes the tag needs, such as the type of an equipment. */
	type?: string
	children?: readonly Made[]
}

async function addMade(params: { tx: Parent['tx']; parent: AnyRefOrRecord; made: Made }) {
	const { tx, parent, made } = params
	const { tagName, name, uuid, originUuid, type, children = [] } = made
	const added = await addChildOf({
		tx,
		parent,
		tagName,
		attributes: {
			name,
			...(type && { type }),
			...(uuid && { uuid }),
			...(originUuid && { originUuid }),
		},
	})
	// a role holds at least one content: a role made with no child gets an empty one
	if (tagName === 'FunctionRole' && children.length === 0) {
		await addChildOf({ tx, parent: added, tagName: 'FunctionRoleContent', attributes: {} })
	}
	for (const child of children) await addMade({ tx, parent: added, made: child })
}

/** The project made the given elements of its own under the placed element of a tag and name: no lineage. */
export function projectMakes(params: {
	under: { tagName: Scl.ElementsOf; name: string }
	made: readonly Made[]
}): DocumentEdit {
	return async function makeElements({ query, tx }) {
		const parent = await findNamedElement({ query, ...params.under })
		for (const made of params.made) await addMade({ tx, parent, made })
	}
}

/** The newer template gains the given elements under the element of the id the template's document names. */
export function templateGains(params: {
	under: { tagName: string; id: string }
	made: readonly Made[]
}): DocumentEdit {
	return async function gainElements({ tx }) {
		for (const made of params.made) await addMade({ tx, parent: params.under as never, made })
	}
}

/** Whether the definition gives a tag an `originUuid` attribute: the pair can write one only where it does. */
export function carriesOriginUuid(tagName: string): boolean {
	const { details } = DEFINITION[tagName as keyof typeof DEFINITION].attributes as {
		details: Record<string, unknown>
	}
	return 'originUuid' in details
}
