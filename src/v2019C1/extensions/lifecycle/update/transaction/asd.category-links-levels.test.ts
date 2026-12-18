/// <reference types="vite/client" />
import {
	gainCat2ForProtAndItsLink,
	gainTheSiblingAndItsLink,
} from './__tests__/category-links-test-edits'
import {
	expectLinksHeld,
	expectMappedAsLinked,
	forkApplicationTwice,
	updateApplicationFromSameFile,
} from './__tests__/category-links-test-steps'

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

/**
 * Skips what an application instance and the functions placed for it add (its function, its function reference), and
 * its link too unless `keepTheLink`; accepts every other group.
 */
function skipInstance(params: {
	position: number
	keepTheLink?: true
}): (report: DiffReport) => DecisionMap {
	return function decide(report) {
		const applications = report.instances.filter(
			(instance) => instance.rootRef?.tagName === 'Application',
		)
		const owner = applications[params.position]?.rootRef?.id
		const skipped = new Set(
			report.instances
				.filter((instance) => instance.rootRef?.id === owner || instance.placedFor?.id === owner)
				.flatMap((instance) => instance.groups)
				.filter(
					(group) => params.keepTheLink !== true || group.primary.tagName !== 'FunctionCategoryRef',
				)
				.map((group) => group.id),
		)
		return new Map(
			allGroups(report).map((group) => [group.id, skipped.has(group.id) ? 'skip' : 'accept']),
		)
	}
}

describe('an application of two instances updated from a newer template gaining a function, its category and the link', () => {
	const twoInstances: UpdateApplicationParams = {
		sourceXml: fixtureOf(
			'a-template-application-of-the-function-prot-whose-sibling-function-ctl-sits-in-cat2',
		),
		targetXml: fixtureOf(
			'a-project-holding-the-category-cat-in-its-substation-with-two-voltage-levels',
		),
		placeAt: [
			{ tagName: 'VoltageLevel', id: 'level' },
			{ tagName: 'VoltageLevel', id: 'level-2' },
		],
		editTemplate: gainTheSiblingAndItsLink,
	}

	for (const position of [0, 1]) {
		it(`everything of instance ${position + 1} skipped, the other accepted → the other's link written on its category and no link naming nothing`, async () => {
			const update = await updateApplicationFromSameFile({
				...twoInstances,
				decide: skipInstance({ position }),
			})
			expect({ error: update.error, danglingLinks: update.danglingLinks }).toEqual({
				error: undefined,
				danglingLinks: [],
			})
			expect(update.links.filter((name) => name === 'CAT2')).toHaveLength(1)
		})

		it(`the function of instance ${position + 1} skipped, its link accepted, the other accepted → refused before anything is written`, async () => {
			const update = await updateApplicationFromSameFile({
				...twoInstances,
				decide: skipInstance({ position, keepTheLink: true }),
			})
			expect({
				errorCode: update.errorCode,
				operations: update.operations,
				unchanged: update.unchanged,
			}).toEqual({ errorCode: 'SCL1006', operations: 0, unchanged: true })
		})
	}
})

/**
 * Skips the group adding the category on the function the instance holds (the second instance's function is named
 * `Prot_1`), and the instance's link unless `keepTheLink`; accepts every other group.
 */
function skipCategoryOfInstance(params: {
	position: number
	keepTheLink?: true
}): (report: DiffReport) => DecisionMap {
	const applicationName = ['HMI', 'HMI_1'][params.position]
	const functionName = ['Prot', 'Prot_1'][params.position]
	return function decide(report) {
		const skipped = new Set(
			report.instances
				.filter(
					(instance) =>
						instance.title === functionName ||
						(params.keepTheLink !== true && instance.title === applicationName),
				)
				.flatMap((instance) => instance.groups)
				.map((group) => group.id),
		)
		return new Map(
			allGroups(report).map((group) => [group.id, skipped.has(group.id) ? 'skip' : 'accept']),
		)
	}
}

describe('an application of two instances updated from a newer template whose new category classifies a function both hold', () => {
	const bothHoldTheFunction: UpdateApplicationParams = {
		sourceXml: fixtureOf(
			'a-template-application-of-the-function-prot-whose-sibling-function-ctl-sits-in-cat2',
		),
		targetXml: fixtureOf(
			'a-project-holding-the-category-cat-in-its-substation-with-two-voltage-levels',
		),
		placeAt: [
			{ tagName: 'VoltageLevel', id: 'level' },
			{ tagName: 'VoltageLevel', id: 'level-2' },
		],
		editTemplate: gainCat2ForProtAndItsLink,
	}

	for (const position of [0, 1]) {
		it(`the category group of instance ${position + 1} skipped with its link, the other accepted → applied, no link naming nothing`, async () => {
			const update = await updateApplicationFromSameFile({
				...bothHoldTheFunction,
				decide: skipCategoryOfInstance({ position }),
			})
			expect({ error: update.error, danglingLinks: update.danglingLinks }).toEqual({
				error: undefined,
				danglingLinks: [],
			})
		})

		it(`the category group of instance ${position + 1} skipped, its link accepted, the other accepted → refused before anything is written`, async () => {
			const update = await updateApplicationFromSameFile({
				...bothHoldTheFunction,
				decide: skipCategoryOfInstance({ position, keepTheLink: true }),
			})
			expect({
				errorCode: update.errorCode,
				operations: update.operations,
				unchanged: update.unchanged,
			}).toEqual({ errorCode: 'SCL1006', operations: 0, unchanged: true })
		})
	}

	it('one instance, its category group skipped with its link → applied, no link naming nothing', async () => {
		const update = await updateApplicationFromSameFile({
			...bothHoldTheFunction,
			placeAt: [{ tagName: 'VoltageLevel', id: 'level' }],
			decide: skipCategoryOfInstance({ position: 0 }),
		})
		expect({ error: update.error, danglingLinks: update.danglingLinks }).toEqual({
			error: undefined,
			danglingLinks: [],
		})
	})

	it('one instance, its category group skipped, its link accepted → refused before anything is written', async () => {
		const update = await updateApplicationFromSameFile({
			...bothHoldTheFunction,
			placeAt: [{ tagName: 'VoltageLevel', id: 'level' }],
			decide: skipCategoryOfInstance({ position: 0, keepTheLink: true }),
		})
		expect({
			errorCode: update.errorCode,
			operations: update.operations,
			unchanged: update.unchanged,
		}).toEqual({ errorCode: 'SCL1006', operations: 0, unchanged: true })
	})
})
