/// <reference types="vite/client" />
import {
	deleteCategoryNamed,
	gainTheLinkToCat,
	inSequence,
	leaveOutTheVariantsFunction,
	linkTheProjectsOwnCategoryPx,
	renameCategoryNamed,
} from './__tests__/category-links-test-edits'
import { updateApplicationFromSameFile } from './__tests__/category-links-test-steps'

import { describe, expect, it } from 'vitest'

import { allGroups } from '@/v2019C1/extensions/lifecycle/engine/diff'

import type {
	DocumentEdit,
	UpdateApplicationParams,
} from './__tests__/category-links-test-steps.types'
import type { DecisionMap, DiffReport } from '@/v2019C1/extensions/lifecycle/engine/diff.types'

/** The fixtures of this file, whole documents read as they are. */
const FIXTURES: Readonly<Record<string, string>> = import.meta.glob<string>(
	'./fixtures/category-links/*.xml',
	{ query: '?raw', import: 'default', eager: true },
)

function fixtureOf(name: string): string {
	return FIXTURES[`./fixtures/category-links/${name}.xml`] ?? ''
}

/** The template: Prot, and Ctl added by the variant V2, linked to CAT (classifying Prot) and CAT2 (classifying Ctl). */
const variantTemplate = fixtureOf(
	'a-template-application-of-the-functions-prot-and-ctl-with-a-variant-adding-ctl',
)
const subCategoryVariantTemplate = fixtureOf(
	'a-template-application-of-the-functions-prot-and-ctl-with-a-variant-adding-ctl-linking-the-subcategory-s-of-cat2',
)
const projectHoldingCat2OfItsOwn = fixtureOf(
	'a-project-holding-the-categories-cat-and-cat2-classifying-a-function-of-its-own',
)

const renameCat2 = renameCategoryNamed({ tagName: 'FunctionCategory', from: 'CAT2', to: 'R2' })
const leaveOutCtl = leaveOutTheVariantsFunction({ deleteTheFunction: false })
const deleteCtl = leaveOutTheVariantsFunction({ deleteTheFunction: true })

type Expected = { groups: string[]; links: string[]; secondGroups: string[] }

/** Updates from the template the application was placed from, and reads what the update listed and wrote. */
async function updateAndRead(params: UpdateApplicationParams): Promise<Expected> {
	const update = await updateApplicationFromSameFile(params)
	expect(update.error, 'error').toBeUndefined()
	expect(update.danglingLinks).toEqual([])
	return { groups: update.groups, links: update.links, secondGroups: update.secondGroups }
}

/** Skips every group of the tags given and accepts the others. */
function skipTags(tags: string[]): (report: DiffReport) => DecisionMap {
	return function decide(report) {
		return new Map(
			allGroups(report).map((group) => [
				group.id,
				tags.includes(group.primary.tagName) ? 'skip' : 'accept',
			]),
		)
	}
}

describe('an application updated from the template it was placed from - a variant chosen that leaves out a function', () => {
	const classifiedByTheKeptFunction = ['target-only FunctionCatRef']
	for (const { label, targetXml, edit, editTemplate, expected } of [
		{
			label: 'its category renamed in the project',
			targetXml: fixtureOf('a-project-holding-the-categories-cat-and-cat2-in-its-substation'),
			edit: inSequence(leaveOutCtl, renameCat2),
			expected: { groups: classifiedByTheKeptFunction, links: ['CAT', 'R2'] },
		},
		{
			label: 'its category renamed in the project and the instance holding a link of its own',
			targetXml: fixtureOf('a-project-holding-the-categories-cat-cat2-and-px'),
			edit: inSequence(leaveOutCtl, renameCat2, linkTheProjectsOwnCategoryPx),
			expected: {
				groups: ['removed FunctionCategoryRef', ...classifiedByTheKeptFunction],
				links: ['CAT', 'R2'],
			},
		},
		{
			label: 'its category renamed in the project and its name given to another category',
			targetXml: fixtureOf('a-project-holding-the-categories-cat-cat2-and-oth'),
			edit: inSequence(
				leaveOutCtl,
				renameCat2,
				renameCategoryNamed({ tagName: 'FunctionCategory', from: 'OTH', to: 'CAT2' }),
			),
			expected: { groups: classifiedByTheKeptFunction, links: ['CAT', 'R2'] },
		},
		{
			label: 'the template renaming its category',
			targetXml: fixtureOf('a-project-holding-the-categories-cat-and-cat2-in-its-substation'),
			edit: leaveOutCtl,
			editTemplate: renameCategoryNamed({
				tagName: 'FunctionCategory',
				from: 'CAT2',
				to: 'CAT2N',
			}),
			expected: { groups: classifiedByTheKeptFunction, links: ['CAT', 'CAT2'] },
		},
	] as {
		label: string
		targetXml: string
		edit: DocumentEdit
		editTemplate?: DocumentEdit
		expected: { groups: string[]; links: string[] }
	}[]) {
		it(`the variant not adding the function chosen, ${label} → the links kept on the project's categories`, async () => {
			const read = await updateAndRead({
				sourceXml: variantTemplate,
				targetXml,
				editProject: edit,
				editTemplate,
			})
			expect(read).toEqual({ ...expected, secondGroups: classifiedByTheKeptFunction })
		})
	}
})

describe('an application updated from the template it was placed from - a function the instance deleted with its variant', () => {
	for (const { label, sourceXml, targetXml, edit, editTemplate, placementMappings, expected } of [
		{
			label: 'nothing renamed',
			targetXml: projectHoldingCat2OfItsOwn,
			edit: deleteCtl,
			expected: { groups: [], links: ['CAT', 'CAT2'] },
		},
		{
			label: 'its category renamed in the project',
			targetXml: projectHoldingCat2OfItsOwn,
			edit: inSequence(deleteCtl, renameCat2),
			expected: { groups: [], links: ['CAT', 'R2'] },
		},
		{
			label: 'its category chosen at the placement among the project categories',
			targetXml: fixtureOf(
				'a-project-holding-the-categories-cat-and-other-classifying-a-function-of-its-own',
			),
			placementMappings: new Map([
				['category-2', { existing: { tagName: 'FunctionCategory', id: 'category-other' } }],
			]),
			edit: deleteCtl,
			expected: { groups: [], links: ['CAT', 'OTHER'] },
		},
		{
			label: 'its category deleted with its link',
			targetXml: fixtureOf('a-project-holding-the-category-cat-in-its-substation'),
			edit: inSequence(deleteCtl, deleteCategoryNamed('CAT2')),
			expected: { groups: [], links: ['CAT'] },
		},
		{
			label: 'its category placed and kept empty',
			targetXml: fixtureOf('a-project-holding-the-category-cat-in-its-substation'),
			edit: deleteCtl,
			expected: { groups: [], links: ['CAT'] },
		},
		{
			label: 'its category a sub-category renamed in the project',
			sourceXml: subCategoryVariantTemplate,
			targetXml: fixtureOf(
				'a-project-holding-the-category-cat-and-cat2-with-its-subcategory-s-classifying-a-function-of-its-own',
			),
			edit: inSequence(
				deleteCtl,
				renameCategoryNamed({ tagName: 'SubCategory', from: 'S', to: 'RS' }),
			),
			expected: { groups: [], links: ['CAT', 'RS'] },
		},
		{
			label: 'its category renamed in the project and the instance holding a link of its own',
			targetXml: fixtureOf(
				'a-project-holding-the-categories-cat-cat2-and-px-classifying-a-function-of-its-own',
			),
			edit: inSequence(deleteCtl, renameCat2, linkTheProjectsOwnCategoryPx),
			expected: { groups: [], links: ['CAT', 'R2', 'PX'] },
		},
	] as {
		label: string
		sourceXml?: string
		targetXml: string
		edit: DocumentEdit
		editTemplate?: DocumentEdit
		placementMappings?: UpdateApplicationParams['placementMappings']
		expected: { groups: string[]; links: string[] }
	}[]) {
		it(`the function left out by the variant deleted, ${label} → no link naming nothing and a second update offering nothing`, async () => {
			const read = await updateAndRead({
				sourceXml: sourceXml ?? variantTemplate,
				targetXml,
				placementMappings,
				editProject: edit,
				editTemplate,
			})
			expect(read).toEqual({ ...expected, secondGroups: [] })
		})
	}

	it('an unrelated change of the template, its category renamed in the project → the change written and the links unchanged', async () => {
		const read = await updateAndRead({
			sourceXml: variantTemplate,
			targetXml: projectHoldingCat2OfItsOwn,
			editProject: inSequence(deleteCtl, renameCat2),
			editTemplate: async function describeTheApplication({ tx }) {
				await tx.update(
					{ tagName: 'Application', id: 'application' },
					{ attributes: { desc: 'newer' } },
				)
			},
		})
		expect(read).toEqual({
			groups: ['modified Application'],
			links: ['CAT', 'R2'],
			secondGroups: [],
		})
	})
})

/** The project's CAT2 stops classifying Ctl, and its own category MINE classifies the function `functionName` instead. */
function mineClassifies(functionName: string): DocumentEdit {
	return async function classifyByMineAndUnclassifyCat2({ query, tx }) {
		const [classified] = await query.any.findByAttributes({
			tagName: 'Function',
			attributes: { name: [functionName] },
		})
		if (!classified) throw new Error('no function')
		const { uuid } = await query.any.getAttributes(classified)
		const { FunctionCatRef: classifications = [] } = await query.any.findDescendants({
			tagName: 'FunctionCategory',
			id: 'category-2',
		})
		for (const { id } of classifications) await tx.delete({ tagName: 'FunctionCatRef', id })
		await tx.addChild(
			{ tagName: 'FunctionCategory', id: 'category-mine' },
			{
				tagName: 'FunctionCatRef',
				attributes: { function: `S1/${functionName}`, functionUuid: uuid },
			},
		)
	}
}

/** The newer template gains the function Ctl, which the category CAT2 classifies, and its link to CAT2. */
async function gainTheSiblingAndItsLink({ tx }: Parameters<DocumentEdit>[0]): Promise<void> {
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
}

describe('an application updated from the template it was placed from - what the update does not take', () => {
	const protAndCtl = fixtureOf(
		'a-template-application-of-the-functions-prot-and-ctl-linking-the-categories-cat-and-cat2',
	)
	const projectWithMine = fixtureOf(
		'a-project-holding-the-categories-cat-cat2-and-mine-in-its-substation',
	)

	it('a link accepted while the category it names is skipped, the project classifying the function by a category of its own → the link on that category and a second update offering nothing', async () => {
		const read = await updateAndRead({
			sourceXml: protAndCtl,
			targetXml: projectWithMine,
			editProject: mineClassifies('Ctl'),
			decide: skipTags(['FunctionCategory']),
		})
		expect(read).toEqual({
			groups: ['added FunctionCategoryRef'],
			links: ['CAT', 'MINE'],
			secondGroups: [],
		})
	})

	const siblingTemplate = fixtureOf(
		'a-template-application-of-the-function-prot-whose-sibling-function-ctl-sits-in-cat2',
	)
	const projectLackingCat2 = fixtureOf(
		'a-project-holding-the-categories-cat-and-mine-in-its-substation',
	)

	for (const { label, params, tags } of [
		{
			label: 'the category added for it is skipped',
			params: {
				sourceXml: protAndCtl,
				targetXml: projectWithMine,
				editProject: mineClassifies('Prot'),
			},
			tags: ['FunctionCategory'],
		},
		{
			label: 'the function and the category it classifies are skipped',
			params: {
				sourceXml: siblingTemplate,
				targetXml: projectLackingCat2,
				editTemplate: gainTheSiblingAndItsLink,
			},
			tags: ['FunctionRef', 'Function'],
		},
	] as {
		label: string
		params: Pick<
			UpdateApplicationParams,
			'sourceXml' | 'targetXml' | 'editProject' | 'editTemplate'
		>
		tags: string[]
	}[]) {
		it(`a link accepted while ${label} → refused before anything is written`, async () => {
			const update = await updateApplicationFromSameFile({ ...params, decide: skipTags(tags) })
			expect({
				errorCode: update.errorCode,
				operations: update.operations,
				unchanged: update.unchanged,
				danglingLinks: update.danglingLinks,
			}).toEqual({ errorCode: 'SCL1006', operations: 0, unchanged: true, danglingLinks: [] })
		})
	}

	for (const { label, params, tags, groups } of [
		{
			label: 'the category added for it are skipped',
			params: {
				sourceXml: protAndCtl,
				targetXml: projectWithMine,
				editProject: mineClassifies('Prot'),
			},
			tags: ['FunctionCategory', 'FunctionCategoryRef'],
			groups: ['added FunctionCategoryRef', 'added FunctionCategory'],
		},
		{
			label: 'the function and the category it classifies are skipped',
			params: {
				sourceXml: siblingTemplate,
				targetXml: projectLackingCat2,
				editTemplate: gainTheSiblingAndItsLink,
			},
			tags: ['FunctionRef', 'Function', 'FunctionCategoryRef'],
			groups: ['added FunctionRef', 'added FunctionCategoryRef', 'added Function'],
		},
	] as {
		label: string
		params: Pick<
			UpdateApplicationParams,
			'sourceXml' | 'targetXml' | 'editProject' | 'editTemplate'
		>
		tags: string[]
		groups: string[]
	}[]) {
		it(`a link skipped with ${label} → no link written and none naming nothing`, async () => {
			const update = await updateApplicationFromSameFile({ ...params, decide: skipTags(tags) })
			expect({
				error: update.error,
				links: update.links,
				danglingLinks: update.danglingLinks,
				secondGroups: update.secondGroups,
			}).toEqual({ error: undefined, links: ['CAT'], danglingLinks: [], secondGroups: groups })
		})
	}
})

describe('an application updated from a newer template - the link to a category the project holds', () => {
	it('a link gained to a category the project already holds → a group depending on no other group', async () => {
		const update = await updateApplicationFromSameFile({
			sourceXml: fixtureOf('a-template-application-holding-the-category-cat-without-linking-it'),
			targetXml: fixtureOf('a-project-holding-the-category-cat-in-its-substation'),
			editTemplate: gainTheLinkToCat,
		})
		expect({ groups: update.groups, linkDependencies: update.linkDependencies }).toEqual({
			groups: ['added FunctionCategoryRef'],
			linkDependencies: [[]],
		})
	})
})
