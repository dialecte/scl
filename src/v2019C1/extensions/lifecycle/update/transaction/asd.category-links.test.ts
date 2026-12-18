/// <reference types="vite/client" />
import {
	expectLinksHeld,
	expectMappedAsLinked,
	updateApplicationFromSameFile,
} from './__tests__/category-links-test-steps'

import { describe, expect, it } from 'vitest'

import type { DocumentEdit } from './__tests__/category-links-test-steps.types'
import type { DecisionMappings } from '@/v2019C1/extensions/lifecycle/mapping/mapping.types'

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
const projectWithCatAndOther = fixtureOf(
	'a-project-holding-the-categories-cat-and-other-in-its-substation',
)

function renameCategory(params: { id: string; name: string }): DocumentEdit {
	return async function rename({ tx }) {
		await tx.update(
			{ tagName: 'FunctionCategory', id: params.id },
			{ attributes: { name: params.name } },
		)
	}
}

const chooseOther: DecisionMappings = new Map([
	['category', { existing: { tagName: 'FunctionCategory', id: 'category-other' } }],
])

describe('an application updated from the template it was placed from - its links follow the category the instance holds', () => {
	it("a category mapped by name onto the project's own → no group and the link naming it", async () => {
		const update = await updateApplicationFromSameFile({
			sourceXml: catTemplate,
			targetXml: projectWithCat,
		})
		expectLinksHeld({ update, links: ['CAT'] })
	})

	for (const { label, sourceXml, targetXml, links } of [
		{
			label: 'a SubCategory',
			sourceXml: fixtureOf('a-template-application-linking-the-subcategory-sub'),
			targetXml: fixtureOf('a-project-holding-the-category-cat-with-its-subcategory-sub'),
			links: ['SUB'],
		},
		{
			label: 'a nested SubCategory',
			sourceXml: fixtureOf('a-template-application-linking-the-nested-subcategory-sub-of-sub'),
			targetXml: fixtureOf(
				'a-project-holding-the-category-cat-with-its-nested-subcategory-sub-of-sub',
			),
			links: ['SUB'],
		},
		{
			label: "a category carrying another template's lineage",
			sourceXml: catTemplate,
			targetXml: fixtureOf(
				'a-project-holding-the-category-cat-carrying-the-lineage-of-another-template',
			),
			links: ['CAT'],
		},
	]) {
		it(`${label}, updated from the same template → no group and the link naming an element`, async () => {
			const update = await updateApplicationFromSameFile({ sourceXml, targetXml })
			expectLinksHeld({ update, links })
		})
	}

	for (const { label, sourceXml, targetXml, links } of [
		{
			label: 'an application in a bay',
			sourceXml: fixtureOf('a-template-substation-whose-bay-application-links-the-category-cat'),
			targetXml: fixtureOf('a-project-holding-the-category-cat-in-a-level-without-a-bay'),
			links: ['CAT'],
		},
		{
			label: 'two applications sharing a function',
			sourceXml: fixtureOf(
				'a-template-substation-whose-bay-holds-two-applications-sharing-a-function',
			),
			targetXml: fixtureOf(
				'a-project-holding-the-categories-cat-and-cat2-in-a-level-without-a-bay',
			),
			links: ['CAT', 'CAT', 'CAT2'],
		},
	]) {
		it(`a substation update cascading to ${label} → no group and every link naming an element`, async () => {
			const update = await updateApplicationFromSameFile({ verb: 'ssd', sourceXml, targetXml })
			expectLinksHeld({ update, links })
		})
	}

	for (const { label, targetXml, edit } of [
		{
			label: 'the project category renamed since the placement',
			targetXml: projectWithCat,
			edit: renameCategory({ id: 'category', name: 'RENAMED' }),
		},
		{
			label: 'the project category renamed and its old name given to another',
			targetXml: projectWithCatAndOther,
			edit: async function renameAndSwap({ tx }) {
				await tx.update(
					{ tagName: 'FunctionCategory', id: 'category' },
					{ attributes: { name: 'RENAMED' } },
				)
				await tx.update(
					{ tagName: 'FunctionCategory', id: 'category-other' },
					{ attributes: { name: 'CAT' } },
				)
			} satisfies DocumentEdit,
		},
	]) {
		it(`${label}, updated from the same template → the link stays on the renamed category`, async () => {
			const update = await updateApplicationFromSameFile({
				sourceXml: catTemplate,
				targetXml,
				editProject: edit,
			})
			expectLinksHeld({ update, links: ['RENAMED'] })
		})
	}

	for (const { label, targetXml } of [
		{
			label: 'the project holding no other named like the template',
			targetXml: fixtureOf('a-project-holding-the-category-other-in-its-substation'),
		},
		{
			label: 'the project also holding a category named like the template',
			targetXml: projectWithCatAndOther,
		},
	]) {
		it(`another category chosen at placement, ${label}, updated from the same template → the link stays on the chosen one`, async () => {
			const update = await updateApplicationFromSameFile({
				sourceXml: catTemplate,
				targetXml,
				placementMappings: chooseOther,
			})
			expectLinksHeld({ update, links: ['OTHER'] })
		})
	}

	it("a function also classified by a category of the project's own and a newer template gaining a function, its category and the link → the link on the new category and a second update offering no link", async () => {
		const update = await updateApplicationFromSameFile({
			sourceXml: fixtureOf(
				'a-template-application-of-the-function-prot-whose-sibling-function-ctl-sits-in-cat2',
			),
			targetXml: fixtureOf('a-project-holding-the-categories-cat-cat2-and-mine-in-its-substation'),
			editProject: async function classifyByMine({ query, tx }) {
				const [prot] = await query.getRecordsByTagName('Function')
				if (!prot) throw new Error('no function')
				const { uuid } = await query.any.getAttributes(prot)
				await tx.addChild(
					{ tagName: 'FunctionCategory', id: 'category-mine' },
					{ tagName: 'FunctionCatRef', attributes: { function: 'S1/Prot', functionUuid: uuid } },
				)
			},
			editTemplate: async function gainTheSiblingAndItsLink({ tx }) {
				await tx.addChild(
					{ tagName: 'FunctionRoleContent', id: 'content' },
					{
						tagName: 'FunctionRef',
						attributes: {
							function: 'TEMPLATE/Ctl',
							functionUuid: 'a0000000-0000-4000-8000-000000000005',
						},
					},
				)
				await tx.addChild(
					{ tagName: 'FunctionRoleContent', id: 'content' },
					{
						tagName: 'FunctionCategoryRef',
						attributes: {
							functionCategory: 'TEMPLATE/CAT2',
							functionCategoryUuid: 'a0000000-0000-4000-8000-000000000201',
						},
					},
				)
			},
		})
		expect({
			groups: [...update.groups].sort(),
			links: update.links,
			danglingLinks: update.danglingLinks,
			secondLinkGroups: update.secondGroups.filter((group) =>
				group.endsWith('FunctionCategoryRef'),
			),
		}).toEqual({
			groups: [
				'added Function',
				'added FunctionCategoryRef',
				'added FunctionRef',
				'target-only FunctionCatRef',
			],
			links: ['CAT', 'CAT2'],
			danglingLinks: [],
			secondLinkGroups: [],
		})
		expectMappedAsLinked(update)
	})
})
