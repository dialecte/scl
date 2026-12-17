/// <reference types="vite/client" />
import {
	expectLinksHeld,
	expectMappedAsLinked,
	forkApplicationTwice,
	updateApplicationFromSameFile,
} from './__tests__/category-links-test-steps'

import { describe, expect, it } from 'vitest'

import type { DocumentEdit } from './__tests__/category-links-test-steps.types'

/** The fixtures of this file, whole documents read as they are. */
const FIXTURES: Readonly<Record<string, string>> = import.meta.glob<string>(
	'./fixtures/category-links/*.xml',
	{ query: '?raw', import: 'default', eager: true },
)

function fixtureOf(name: string): string {
	return FIXTURES[`./fixtures/category-links/${name}.xml`] ?? ''
}

const catTemplate = fixtureOf('a-template-application-linking-the-category-cat')
const projectWithCat = fixtureOf('a-project-holding-the-category-cat-in-its-substation')

function renameCategory(params: { id: string; name: string }): DocumentEdit {
	return async function rename({ tx }) {
		await tx.update(
			{ tagName: 'FunctionCategory', id: params.id },
			{ attributes: { name: params.name } },
		)
	}
}

/** The newer template gains a link to the category CAT, which it already holds. */
async function gainTheLink({ tx }: Parameters<DocumentEdit>[0]): Promise<void> {
	await tx.addChild(
		{ tagName: 'FunctionRoleContent', id: 'content' },
		{
			tagName: 'FunctionCategoryRef',
			attributes: {
				functionCategory: 'TEMPLATE/CAT',
				functionCategoryUuid: 'a0000000-0000-4000-8000-000000000200',
			},
		},
	)
}

describe('an application updated from the template it was placed from - the level that holds the category', () => {
	for (const { label, sourceXml, targetXml } of [
		{
			label: 'a category of the voltage level',
			sourceXml: fixtureOf('a-template-application-linking-the-category-cat-of-a-voltage-level'),
			targetXml: fixtureOf('a-project-holding-the-category-cat-in-its-voltage-level'),
		},
		{
			label: 'a category of the bay',
			sourceXml: fixtureOf('a-template-application-linking-the-category-cat-of-a-bay'),
			targetXml: fixtureOf('a-project-holding-the-category-cat-in-its-bay'),
		},
	]) {
		it(`an application placed at a bay whose link names ${label} → no group and the link naming an element`, async () => {
			const update = await updateApplicationFromSameFile({
				sourceXml,
				targetXml,
				anchor: { tagName: 'Bay', id: 'bay' },
			})
			expectLinksHeld({ update, links: ['CAT'] })
		})
	}

	it('two instances in two voltage levels, two categories, one renamed → no group and the four links naming an element', async () => {
		const update = await updateApplicationFromSameFile({
			sourceXml: fixtureOf('a-template-application-linking-the-categories-cat-and-cat2'),
			targetXml: fixtureOf(
				'a-project-holding-the-categories-cat-and-cat2-in-its-substation-with-two-voltage-levels',
			),
			placeAt: [
				{ tagName: 'VoltageLevel', id: 'level' },
				{ tagName: 'VoltageLevel', id: 'level-2' },
			],
			editProject: renameCategory({ id: 'category-2', name: 'RENAMED2' }),
		})
		expectLinksHeld({ update, links: ['CAT', 'RENAMED2', 'CAT', 'RENAMED2'] })
	})
})

describe('an application updated from a newer template - the links it gains', () => {
	for (const { label, edit, name } of [
		{ label: 'the project category', edit: undefined, name: 'CAT' },
		{
			label: 'the project category renamed since the placement',
			edit: renameCategory({ id: 'category', name: 'RENAMED' }),
			name: 'RENAMED',
		},
	]) {
		it(`a newer template gaining a link to a category it already holds, ${label} → one added link naming it`, async () => {
			const update = await updateApplicationFromSameFile({
				sourceXml: fixtureOf('a-template-application-holding-the-category-cat-without-linking-it'),
				targetXml: projectWithCat,
				editProject: edit,
				editTemplate: gainTheLink,
			})
			expect({
				groups: update.groups,
				links: update.links,
				danglingLinks: update.danglingLinks,
				secondGroups: update.secondGroups,
			}).toEqual({
				groups: ['added FunctionCategoryRef'],
				links: [name],
				danglingLinks: [],
				secondGroups: [],
			})
		})
	}

	it('a newer template adding only a sub-function, the project holding the category by name → only the sub-function listed and the link untouched', async () => {
		const update = await updateApplicationFromSameFile({
			sourceXml: catTemplate,
			targetXml: projectWithCat,
			editTemplate: async function gainTheSubFunction({ tx }) {
				await tx.addChild(
					{ tagName: 'Function', id: 'function' },
					{
						tagName: 'SubFunction',
						attributes: { name: 'Sub', uuid: 'a0000000-0000-4000-8000-000000000009' },
					},
				)
			},
		})
		expect({
			groups: update.groups,
			links: update.links,
			danglingLinks: update.danglingLinks,
			secondGroups: update.secondGroups,
		}).toEqual({
			groups: ['added SubFunction'],
			links: ['CAT'],
			danglingLinks: [],
			secondGroups: [],
		})
		expectMappedAsLinked(update)
	})
})

describe('an application updated from the template it was placed from - a function a variant leaves out', () => {
	for (const { label, targetXml } of [
		{
			label: 'the project holding it',
			targetXml: fixtureOf('a-project-holding-the-categories-cat-and-cat2-in-its-substation'),
		},
		{
			label: 'the project lacking it',
			targetXml: projectWithCat,
		},
	]) {
		it(`a variant leaving out a function whose category is linked, ${label} → no group and no link naming nothing`, async () => {
			const update = await updateApplicationFromSameFile({
				sourceXml: fixtureOf(
					'a-template-application-of-the-functions-prot-and-ctl-with-a-variant-adding-ctl',
				),
				targetXml,
			})
			expect({
				groups: update.groups,
				links: update.links,
				danglingLinks: update.danglingLinks,
				secondGroups: update.secondGroups,
			}).toEqual({ groups: [], links: ['CAT', 'CAT2'], danglingLinks: [], secondGroups: [] })
		})
	}
})

describe('an application forked twice from the same file', () => {
	it('a second fork into a project that mapped the category → no group and the link on the project category', async () => {
		const forks = await forkApplicationTwice({ sourceXml: catTemplate, targetXml: projectWithCat })
		expect(forks[1]).toEqual({ groups: [], links: ['CAT'], danglingLinks: [] })
	})
})
