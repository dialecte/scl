/// <reference types="vite/client" />
import { updateWithMatchChoices } from './__tests__/update-matches-by-name-offers-steps'

import { toRef } from '@dialecte/core/helpers'
import { describe, expect, it } from 'vitest'

import { readAttribute } from '@/v2019C1/helpers'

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

/** The newer template gains a role EXTRA holding a content. */
async function gainTheRoleExtra({ tx }: Parameters<DocumentEdit>[0]): Promise<void> {
	const role = await tx.addChild(
		{ tagName: 'Application', id: 'application' },
		{ tagName: 'FunctionRole', attributes: { name: 'EXTRA', uuid: TEMPLATE_ROLE_UUID } },
	)
	await tx.addChild(role, { tagName: 'FunctionRoleContent', attributes: {} })
}

/** The project made a role EXTRA of its own in its placed application: no lineage, one empty content. */
async function projectMadeTheRoleExtra({ query, tx }: Parameters<DocumentEdit>[0]): Promise<void> {
	const applications = await query.getRecordsByTagName('Application')
	const placed = applications.find(
		(application) =>
			readAttribute({ record: application, name: 'name', defaults: 'none' }) === 'HMI',
	)
	if (!placed) throw new Error('no placed application')
	const role = await tx.addChild(
		toRef(placed) as never,
		{ tagName: 'FunctionRole', attributes: { name: 'EXTRA' } } as never,
	)
	await tx.addChild(role as never, { tagName: 'FunctionRoleContent', attributes: {} } as never)
}

/** The consumer declines every match choice offered: a new element is added beside the project's. */
function declineEveryChoice(offered: OfferedMapping[]): DecisionMappings {
	return new Map(offered.map((choice) => [choice.id, { create: {} }]))
}

describe('an application updated from a newer template adding a role the project made by name, the match declined', () => {
	it("the same declined and applied, updated again → only the project's own role listed target-only, no operation and no match choice (the decline sticks)", async () => {
		const update = await updateWithMatchChoices({
			sourceXml: roleTemplate,
			targetXml: plainProject,
			editProject: projectMadeTheRoleExtra,
			editTemplate: gainTheRoleExtra,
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
