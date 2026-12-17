/// <reference types="vite/client" />
import { updateApplicationFromSameFile } from './__tests__/category-links-test-steps'

import { describe, expect, it } from 'vitest'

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
const subCategoryTemplate = fixtureOf('a-template-application-linking-the-subcategory-sub')

describe('an application placed then updated from its template - the links to categories as they hold', () => {
	it('a project SubCategory renamed since the placement, updated from the same template → a link added, a link removed and a SubCategory added, the link ending on the new one', async () => {
		const update = await updateApplicationFromSameFile({
			sourceXml: subCategoryTemplate,
			targetXml: fixtureOf('a-project-holding-the-category-cat-with-its-subcategory-sub'),
			editProject: async function renameTheSubCategory({ query, tx }) {
				const [subCategory] = await query.getRecordsByTagName('SubCategory')
				if (!subCategory) throw new Error('no SubCategory')
				await tx.update(subCategory, { attributes: { name: 'SUBX' } })
			},
		})
		expect({
			groups: [...update.groups].sort(),
			links: update.links,
			danglingLinks: update.danglingLinks,
		}).toEqual({
			groups: ['added FunctionCategoryRef', 'added SubCategory', 'removed FunctionCategoryRef'],
			links: ['SUB'],
			danglingLinks: [],
		})
	})

	it('a choice of category given at update instead of at placement → refused as fixed', async () => {
		const chosen: DecisionMappings = new Map([
			['category', { existing: { tagName: 'FunctionCategory', id: 'category-other' } }],
		])
		const update = await updateApplicationFromSameFile({
			sourceXml: catTemplate,
			targetXml: fixtureOf('a-project-holding-the-categories-cat-and-other-in-its-substation'),
			placementMappings: chosen,
			updateMappings: chosen,
		})
		expect(update.error).toMatch(/is fixed/)
	})

	it('a template link moved to a category that classifies no function, the project holding none → listed as a link change and left naming nothing, as placed', async () => {
		const update = await updateApplicationFromSameFile({
			sourceXml: fixtureOf(
				'a-template-application-also-holding-the-category-lone-classifying-no-function-of-it',
			),
			targetXml: fixtureOf('a-project-holding-no-category'),
			allowDanglingLink: 'a category that classifies no function is placed by nothing',
			editTemplate: async function linkTheOtherCategory({ tx }) {
				await tx.update(
					{ tagName: 'FunctionCategoryRef', id: 'link' },
					{
						attributes: {
							functionCategory: 'TEMPLATE/LONE',
							functionCategoryUuid: 'a0000000-0000-4000-8000-000000000210',
						},
					},
				)
			},
		})
		expect({ groups: [...update.groups].sort(), links: update.links }).toEqual({
			groups: ['added FunctionCategoryRef', 'removed FunctionCategoryRef'],
			links: ['NOTHING'],
		})
	})

	it.each([
		{
			label: 'a link to a held category',
			sourceXml: catTemplate,
			targetXml: fixtureOf('a-project-holding-the-category-cat-in-its-substation'),
			links: ['CAT'],
		},
		{
			label: 'two links to two held categories',
			sourceXml: fixtureOf('a-template-application-linking-the-categories-cat-and-cat2'),
			targetXml: fixtureOf('a-project-holding-the-categories-cat-and-cat2-in-its-substation'),
			links: ['CAT', 'CAT2'],
		},
	])(
		'$label, placed → the link names the element the report maps',
		async ({ sourceXml, targetXml, links }) => {
			const update = await updateApplicationFromSameFile({ sourceXml, targetXml, placeOnly: true })
			expect(update.placedLinks).toEqual(links)
			expect([...new Set(update.placedMappedNames)].sort()).toEqual(links)
		},
	)
})
