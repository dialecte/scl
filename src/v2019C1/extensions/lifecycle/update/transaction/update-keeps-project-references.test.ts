/// <reference types="vite/client" />
import { updateApplicationFromSameFile } from './__tests__/category-links-test-steps'

import { describe, expect, it } from 'vitest'

import type { DocumentEdit } from './__tests__/category-links-test-steps.types'

/** The fixtures of this file, whole documents read as they are. */
const FIXTURES: Readonly<Record<string, string>> = import.meta.glob<string>(
	'./fixtures/keeps-project-references/*.xml',
	{ query: '?raw', import: 'default', eager: true },
)

function fixtureOf(name: string): string {
	return FIXTURES[`./fixtures/keeps-project-references/${name}.xml`] ?? ''
}

const catTemplate = fixtureOf('a-template-application-linking-the-category-cat')
const twoRolesTemplate = fixtureOf('a-template-application-of-two-roles-linking-the-category-cat')
const catAndCat2Template = fixtureOf('a-template-application-linking-the-categories-cat-and-cat2')
const catAndCat2Project = fixtureOf(
	'a-project-holding-the-categories-cat-and-cat2-in-its-substation',
)
const catCat2AndPxProject = fixtureOf('a-project-holding-the-categories-cat-cat2-and-px')
const twoLevelsProject = fixtureOf(
	'a-project-holding-the-categories-cat-cat2-and-px-with-two-voltage-levels',
)

const CATEGORY_UUIDS: Readonly<Record<'PX' | 'CAT2', string>> = {
	PX: 'a0000000-0000-4000-8000-000000000333',
	CAT2: 'a0000000-0000-4000-8000-000000000310',
}

/** The project links the category `name` of its substation in the content of the `index`th instance role. */
function linkTheProjectsCategory(params: { name: 'PX' | 'CAT2'; index: number }): DocumentEdit {
	return async function linkInContent({ query, tx }) {
		const contents = await query.getRecordsByTagName('FunctionRoleContent')
		const content = contents[params.index]
		if (!content) throw new Error(`no content ${params.index}`)
		await tx.addChild(content, {
			tagName: 'FunctionCategoryRef',
			attributes: {
				functionCategory: `S1/${params.name}`,
				functionCategoryUuid: CATEGORY_UUIDS[params.name],
			},
		})
	}
}

/** The newer template gains a sub-function in its function. */
async function gainTheSubFunction({ tx }: Parameters<DocumentEdit>[0]): Promise<void> {
	await tx.addChild(
		{ tagName: 'Function', id: 'function' },
		{
			tagName: 'SubFunction',
			attributes: { name: 'Sub', uuid: 'a0000000-0000-4000-8000-000000000009' },
		},
	)
}

/** The newer template drops its link to CAT2, a category that still classifies a function of the application. */
async function dropTheLinkToCat2({ tx }: Parameters<DocumentEdit>[0]): Promise<void> {
	await tx.delete({ tagName: 'FunctionCategoryRef', id: 'link-2' })
}

describe('an application updated from a newer template - the links the project added to a category', () => {
	it("a link the project added to the category of its root function, a newer template gaining a sub-function → the sub-function is added, the link is kept and listed as the project's, and none is removed", async () => {
		const update = await updateApplicationFromSameFile({
			sourceXml: catTemplate,
			targetXml: catCat2AndPxProject,
			editProject: linkTheProjectsCategory({ name: 'PX', index: 0 }),
			editTemplate: gainTheSubFunction,
		})
		expect(update.groups).toEqual(['target-only FunctionCategoryRef', 'added SubFunction'])
		expect(update.links).toEqual(['CAT', 'PX'])
	})

	it("the same, applied and updated again → only the project's link is listed and nothing is added or removed", async () => {
		const update = await updateApplicationFromSameFile({
			sourceXml: catTemplate,
			targetXml: catCat2AndPxProject,
			editProject: linkTheProjectsCategory({ name: 'PX', index: 0 }),
			editTemplate: gainTheSubFunction,
		})
		expect({ secondGroups: update.secondGroups, links: update.links }).toEqual({
			secondGroups: ['target-only FunctionCategoryRef'],
			links: ['CAT', 'PX'],
		})
	})

	it("two links the project added in two roles of one instance → both are kept and listed as the project's, neither as removed", async () => {
		const update = await updateApplicationFromSameFile({
			sourceXml: twoRolesTemplate,
			targetXml: catCat2AndPxProject,
			editProject: async function linkInBothRoles(context) {
				await linkTheProjectsCategory({ name: 'PX', index: 0 })(context)
				await linkTheProjectsCategory({ name: 'CAT2', index: 1 })(context)
			},
		})
		expect(update.groups).toEqual([
			'target-only FunctionCategoryRef',
			'target-only FunctionCategoryRef',
		])
		expect([...update.links].sort()).toEqual(['CAT', 'CAT', 'CAT2', 'PX'])
	})

	it("the template dropping a link while its category still classifies the function → the link is kept and listed as the project's, not accepted by default", async () => {
		const update = await updateApplicationFromSameFile({
			sourceXml: catAndCat2Template,
			targetXml: catAndCat2Project,
			editTemplate: dropTheLinkToCat2,
		})
		expect(update.groups).toEqual(['target-only FunctionCategoryRef'])
		expect(update.links).toEqual(['CAT', 'CAT2'])
	})

	it('an application of two instances where one holds the project’s link → only that instance keeps it', async () => {
		const update = await updateApplicationFromSameFile({
			sourceXml: catTemplate,
			targetXml: twoLevelsProject,
			placeAt: [
				{ tagName: 'VoltageLevel', id: 'level' },
				{ tagName: 'VoltageLevel', id: 'level-2' },
			],
			editProject: linkTheProjectsCategory({ name: 'PX', index: 0 }),
			editTemplate: gainTheSubFunction,
		})
		expect(update.groups).toEqual([
			'target-only FunctionCategoryRef',
			'added SubFunction',
			'added SubFunction',
		])
		expect([...update.links].sort()).toEqual(['CAT', 'CAT', 'PX'])
	})
})
