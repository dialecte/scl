/// <reference types="vite/client" />
import { updateWithMatchChoices } from './__tests__/update-matches-by-name-offers-steps'

import { toRef } from '@dialecte/core/helpers'
import { describe, expect, it } from 'vitest'

import { KEEP_ON_ORPHAN_REFS } from '@/v2019C1/constants/reference-pairs'
import { PARENTS } from '@/v2019C1/definition/constants.generated'
import { DEFINITION } from '@/v2019C1/definition/definition.generated'
import { readNameMatchTags } from '@/v2019C1/extensions/lifecycle/engine/name-match-tags'
import {
	BARE_TUPLE_REFERRER_TAGS,
	DISPOSABLE_REFERENCE_TAGS,
} from '@/v2019C1/extensions/reference/constants/reference-uuids.constants'
import { isTopologyLevel, readAttribute } from '@/v2019C1/helpers'

import type { DocumentEdit } from './__tests__/category-links-test-steps.types'
import type { OfferedMapping } from './__tests__/update-matches-by-name-offers-steps.types'
import type { DecisionMappings } from '@/v2019C1/extensions/lifecycle/mapping/mapping.types'

/** The fixtures of this file, whole documents read as they are. */
const FIXTURES: Readonly<Record<string, string>> = import.meta.glob<string>(
	'./fixtures/matches-by-name/*.xml',
	{ query: '?raw', import: 'default', eager: true },
)

function fixtureOf(name: string): string {
	return FIXTURES[`./fixtures/matches-by-name/${name}.xml`] ?? ''
}

const roleTemplate = fixtureOf('a-template-application-holding-the-role-root')
const plainProject = fixtureOf('a-project-with-a-substation')

const TEMPLATE_ROLE_UUID = 'a0000000-0000-4000-8000-000000000400'
const TEMPLATE_ROLE_ORIGIN = 'd0000000-0000-4000-8000-000000000401'

/** The newer template gains a role EXTRA holding a content, with the lineage the case gives it. */
function gainTheRoleExtra(lineage: Record<string, string>): DocumentEdit {
	return async function gainRole({ tx }) {
		const role = await tx.addChild(
			{ tagName: 'Application', id: 'application' },
			{
				tagName: 'FunctionRole',
				attributes: { name: 'EXTRA', uuid: TEMPLATE_ROLE_UUID, ...lineage },
			},
		)
		await tx.addChild(role, { tagName: 'FunctionRoleContent', attributes: {} })
	}
}

/** The project made a role EXTRA of its own in its placed application: no lineage, no content. */
async function projectMadeTheRoleExtra({ query, tx }: Parameters<DocumentEdit>[0]): Promise<void> {
	const applications = await query.getRecordsByTagName('Application')
	const placed = applications.find(
		(application) =>
			readAttribute({ record: application, name: 'name', defaults: 'none' }) === 'HMI',
	)
	if (!placed) throw new Error('no placed application')
	await tx.addChild(
		toRef(placed) as never,
		{
			tagName: 'FunctionRole',
			attributes: { name: 'EXTRA' },
		} as never,
	)
}

/** The consumer declines every match choice offered: a new element is added beside the project's. */
function declineEveryChoice(offered: OfferedMapping[]): DecisionMappings {
	return new Map(offered.map((choice) => [choice.id, { create: {} }]))
}

/** The tags of an application, a function or a substation instance the newer template may add under it. */
function tagsUnderAnInstance(): Set<string> {
	const children = new Map<string, string[]>()
	for (const [tagName, parents] of Object.entries(PARENTS)) {
		for (const parent of parents) children.set(parent, [...(children.get(parent) ?? []), tagName])
	}
	const reached = new Set<string>()
	const pending = ['Application', 'Function', 'Substation']
	for (let tagName = pending.pop(); tagName; tagName = pending.pop()) {
		for (const child of children.get(tagName) ?? []) {
			if (reached.has(child)) continue
			reached.add(child)
			pending.push(child)
		}
	}
	return reached
}

/** The tags carrying a template lineage whose name alone identifies them, or that have a required name and no identity. */
function namedTags(): string[] {
	const named: string[] = []
	for (const [tagName, definition] of Object.entries(DEFINITION)) {
		const { details, identityFields = [] } = definition.attributes as {
			details: Record<string, { required?: boolean } | undefined>
			identityFields?: string[]
		}
		if (!details.templateUuid) continue
		const byName = identityFields.length === 1 && identityFields[0] === 'name'
		const requiredNameOnly = identityFields.length === 0 && details.name?.required === true
		if (byName || requiredNameOnly) named.push(tagName)
	}
	return named
}

describe('the tags a template element is matched by name for, derived from the definition', () => {
	it('the derived tag sets, 21 references and the name-matched tags minus the exclusions → equal the counts printed from the constants and the definition', () => {
		const references = [...DISPOSABLE_REFERENCE_TAGS].filter(
			(tagName) => !KEEP_ON_ORPHAN_REFS.has(tagName) && !BARE_TUPLE_REFERRER_TAGS.has(tagName),
		)
		expect(references).toHaveLength(21)

		const named = namedTags()
		expect(named).toHaveLength(40)
		const reachable = tagsUnderAnInstance()
		const expected = named.filter((tagName) => reachable.has(tagName) && !isTopologyLevel(tagName))
		const derived = [...readNameMatchTags()].sort()
		expect(derived).toEqual(expected.sort())
		expect(derived).toHaveLength(23)
		for (const tagName of [
			'FunctionRole',
			'SubCategory',
			'SignalRole',
			'Function',
			'SubFunction',
		]) {
			expect(derived, tagName).toContain(tagName)
		}
		for (const tagName of ['Bay', 'GOOSESecurity', 'SMVSecurity', 'FunctionTemplate', 'DataSet']) {
			expect(derived, tagName).not.toContain(tagName)
		}
	})
})

describe('an application updated from a newer template adding a role the project made by name', () => {
	it('a role the project made with the name of a role the newer template adds → one match choice selected by default and no second role added', async () => {
		const update = await updateWithMatchChoices({
			sourceXml: roleTemplate,
			targetXml: plainProject,
			editProject: projectMadeTheRoleExtra,
			editTemplate: gainTheRoleExtra({}),
		})
		const [projectRole] = update.rolesBefore.filter((role) => role.name === 'EXTRA')
		expect(update.error).toBeUndefined()
		expect(update.offered).toHaveLength(1)
		const [choice] = update.offered
		expect(choice).toMatchObject({
			tagName: 'FunctionRole',
			kind: 'match',
			reason: 'name',
			ambiguous: false,
			locked: false,
			canCreate: true,
			landing: 'existing',
			existingId: projectRole?.id,
			candidateIds: [projectRole?.id],
		})
		expect(choice?.placedForId).toBeDefined()
		expect(choice?.sourceId).toBeDefined()
		expect(choice?.id).toBe(`${choice?.placedForId}::${choice?.sourceId}`)
		expect(update.rolesAfter.filter((role) => role.name === 'EXTRA')).toHaveLength(1)
		expect(update.offeredGroups).not.toContain('added FunctionRole')
	})

	it("the same, applied → the project's role carries the template's templateUuid and originUuid and holds the template's content once", async () => {
		const withOrigin = await updateWithMatchChoices({
			sourceXml: roleTemplate,
			targetXml: plainProject,
			editProject: projectMadeTheRoleExtra,
			editTemplate: gainTheRoleExtra({ originUuid: TEMPLATE_ROLE_ORIGIN }),
		})
		const withoutOrigin = await updateWithMatchChoices({
			sourceXml: roleTemplate,
			targetXml: plainProject,
			editProject: projectMadeTheRoleExtra,
			editTemplate: gainTheRoleExtra({ templateUuid: TEMPLATE_ROLE_ORIGIN }),
		})
		expect(withOrigin.error).toBeUndefined()
		expect(withoutOrigin.error).toBeUndefined()
		const [projectRole] = withOrigin.rolesBefore.filter((role) => role.name === 'EXTRA')
		const extras = withOrigin.rolesAfter.filter((role) => role.name === 'EXTRA')
		expect(extras).toEqual([
			{
				id: projectRole?.id,
				name: 'EXTRA',
				templateUuid: TEMPLATE_ROLE_UUID,
				originUuid: TEMPLATE_ROLE_ORIGIN,
				contents: 1,
			},
		])
		// a template element with no originUuid of its own: its templateUuid is the origin
		const [other] = withoutOrigin.rolesAfter.filter((role) => role.name === 'EXTRA')
		expect(withoutOrigin.rolesAfter.filter((role) => role.name === 'EXTRA')).toHaveLength(1)
		expect(other).toMatchObject({
			templateUuid: TEMPLATE_ROLE_UUID,
			originUuid: TEMPLATE_ROLE_ORIGIN,
			contents: 1,
		})
	})

	it('the same, updated again → no group and no operation', async () => {
		const update = await updateWithMatchChoices({
			sourceXml: roleTemplate,
			targetXml: plainProject,
			editProject: projectMadeTheRoleExtra,
			editTemplate: gainTheRoleExtra({}),
		})
		expect(update.error).toBeUndefined()
		expect(update.offered).toHaveLength(1)
		expect(update.rolesAfter.filter((role) => role.name === 'EXTRA')).toHaveLength(1)
		expect(update.againGroups).toEqual([])
		expect(update.againOperations).toBe(0)
		expect(update.againOffered).toEqual([])
		expect(update.freshOffered).toEqual([])
	})

	it("the same, the consumer declines the choice → the template's role is added beside the project's, named apart, and the report is re-reported before the apply", async () => {
		const update = await updateWithMatchChoices({
			sourceXml: roleTemplate,
			targetXml: plainProject,
			editProject: projectMadeTheRoleExtra,
			editTemplate: gainTheRoleExtra({}),
			choose: declineEveryChoice,
		})
		expect(update.offered).toHaveLength(1)
		expect(update.offeredGroups).not.toContain('added FunctionRole')
		expect(update.chosen).toHaveLength(1)
		expect(update.chosen[0]).toMatchObject({ landing: 'create', id: update.offered[0]?.id })
		expect(update.error).toBeUndefined()
		expect(update.chosenGroups).toContain('added FunctionRole')
		const [projectRole] = update.rolesBefore.filter((role) => role.name === 'EXTRA')
		const kept = update.rolesAfter.find((role) => role.id === projectRole?.id)
		expect(kept).toMatchObject({ name: 'EXTRA', templateUuid: '', originUuid: '', contents: 0 })
		const added = update.rolesAfter.find((role) => role.templateUuid === TEMPLATE_ROLE_UUID)
		expect(added).toMatchObject({ contents: 1 })
		expect(added?.id).not.toBe(projectRole?.id)
		const extras = update.rolesAfter.filter((role) => role.name.startsWith('EXTRA'))
		expect(extras).toHaveLength(2)
		expect(new Set(extras.map((role) => role.name)).size).toBe(2)
		expect(extras.filter((role) => role.templateUuid === TEMPLATE_ROLE_UUID)).toHaveLength(1)
	})

	it('the same declined and applied, updated again → no group, no operation and no match choice (the decline sticks)', async () => {
		const update = await updateWithMatchChoices({
			sourceXml: roleTemplate,
			targetXml: plainProject,
			editProject: projectMadeTheRoleExtra,
			editTemplate: gainTheRoleExtra({}),
			choose: declineEveryChoice,
		})
		expect(update.error).toBeUndefined()
		expect(update.offered).toHaveLength(1)
		expect(update.chosen[0]?.landing).toBe('create')
		expect(update.chosenGroups).toContain('added FunctionRole')
		// the project's own role is still a project element the template does not hold
		expect(update.againGroups).toEqual(['target-only FunctionRole'])
		expect(update.againOperations).toBe(0)
		expect(update.againOffered).toEqual([])
		expect(update.freshOffered).toEqual([])
	})
})
