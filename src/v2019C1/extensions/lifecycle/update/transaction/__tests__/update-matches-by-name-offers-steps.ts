import { toDialecteError } from '@dialecte/core'

import { allGroups } from '@/v2019C1/extensions/lifecycle/engine/diff'
import { readAttribute } from '@/v2019C1/helpers'
import { createSclTestProject } from '@/v2019C1/test'

import type {
	MatchUpdate,
	OfferedMapping,
	OfferParams,
	RoleRead,
} from './update-matches-by-name-offers-steps.types'
import type { Config } from '@/v2019C1/config'
import type { DiffReport } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { DecisionMappings } from '@/v2019C1/extensions/lifecycle/mapping/mapping.types'
import type * as Core from '@dialecte/core'

const MATCH_KIND = 'match'

/** The groups of a report, `<change> <tag>`, sorted. */
function groupsOf(report: DiffReport): string[] {
	return allGroups(report)
		.map((group) => `${group.primary.change} ${group.primary.tagName}`)
		.sort()
}

/** The match choices of a report, its instances' included, as a case reads them. */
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

/** The roles of the application named HMI, with the lineage and the contents each carries. */
async function rolesOfThePlacedApplication(query: Core.Query<Config>): Promise<RoleRead[]> {
	const applications = await query.getRecordsByTagName('Application')
	const roles: RoleRead[] = []
	for (const application of applications) {
		if (readAttribute({ record: application, name: 'name', defaults: 'none' }) !== 'HMI') continue
		const { FunctionRole: found = [] } = await query.any.findDescendants(application)
		for (const role of found) {
			const { FunctionRoleContent: contents = [] } = await query.any.findDescendants(role)
			roles.push({
				id: role.id,
				name: readAttribute({ record: role, name: 'name', defaults: 'none' }),
				templateUuid: readAttribute({ record: role, name: 'templateUuid', defaults: 'none' }),
				originUuid: readAttribute({ record: role, name: 'originUuid', defaults: 'none' }),
				contents: contents.length,
			})
		}
	}
	return roles
}

/**
 * Places the template's application at the project's substation, lets the case edit both sides, reports the update
 * with no choice (what is offered), then with the consumer's choices read from that offer, applies it, and reports
 * again with and without the choices: what a consumer is offered when a newer template adds an element the project
 * already holds by name.
 */
export async function updateWithMatchChoices(params: OfferParams): Promise<MatchUpdate> {
	const { sourceXml, targetXml, editProject, editTemplate, choose } = params
	const { source, target } = await createSclTestProject({
		sourceXml,
		targetXml,
		allowIncoherentReferences: 'the cases leave out what a link names',
	})
	if (!target) throw new Error('target required')
	const lifecycle = {
		verb: 'asd',
		sourceQuery: source.document.query,
		ref: { tagName: 'Application', id: 'application' },
		anchor: { tagName: 'Substation', id: 'substation' },
	} as const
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

	const read: MatchUpdate = {
		rolesBefore: await rolesOfThePlacedApplication(target.document.query),
		offered: [],
		offeredGroups: [],
		chosen: [],
		chosenGroups: [],
		operations: 0,
		rolesAfter: [],
		againOffered: [],
		againGroups: [],
		againOperations: 0,
		freshOffered: [],
		error: undefined,
	}
	try {
		const offer = await target.document.query.lifecycle.report({
			...lifecycle,
			scenario: 'template',
		})
		read.offered = offeredOf(offer)
		read.offeredGroups = groupsOf(offer)
		const mappings: DecisionMappings = choose?.(read.offered) ?? new Map()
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
		read.rolesAfter = await rolesOfThePlacedApplication(target.document.query)
		// a consumer builds its choices from the report in front of it: the second report's own offers
		const afterOffer = await target.document.query.lifecycle.report({
			...lifecycle,
			scenario: 'template',
		})
		const againMappings: DecisionMappings = choose?.(offeredOf(afterOffer)) ?? new Map()
		const again = await target.document.query.lifecycle.report({
			...lifecycle,
			scenario: 'template',
			resolution: { mappings: againMappings },
		})
		read.againOffered = offeredOf(again)
		read.againGroups = groupsOf(again)
		await target.document.transaction(async function applyAgain(tx) {
			await tx.lifecycle.apply({
				...lifecycle,
				scenario: 'template',
				report: again,
				resolution: { decisions: new Map(), mappings: againMappings },
			})
			read.againOperations = tx.getStagedOperations().length
		})
		const fresh = await target.document.query.lifecycle.report({
			...lifecycle,
			scenario: 'template',
		})
		read.freshOffered = offeredOf(fresh)
	} catch (caught) {
		read.error = toDialecteError(caught)?.code ?? String(caught)
	}
	return read
}
