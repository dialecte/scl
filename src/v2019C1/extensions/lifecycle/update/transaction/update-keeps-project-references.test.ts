/// <reference types="vite/client" />
import { listGroups, reportAndApply } from '../../integration/integration-helpers'
import { updateApplicationFromSameFile } from './__tests__/category-links-test-steps'

import { describe, expect, it } from 'vitest'

import { KEEP_ON_ORPHAN_REFS } from '@/v2019C1/constants/reference-pairs'
import { classifyUnpairedReference } from '@/v2019C1/extensions/lifecycle/engine/removal-base'
import {
	BARE_TUPLE_REFERRER_TAGS,
	DISPOSABLE_REFERENCE_TAGS,
} from '@/v2019C1/extensions/reference/constants/reference-uuids.constants'
import { runSclTestCases } from '@/v2019C1/test'

import type { DocumentEdit } from './__tests__/category-links-test-steps.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { LifecycleTarget } from '@/v2019C1/extensions/lifecycle/contract.types'
import type { SclTest } from '@/v2019C1/test'
import type * as Core from '@dialecte/core'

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
const otherCategoryProject = fixtureOf('a-project-holding-the-category-px-another-template-placed')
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

	it("a link the project added from the instance to a category another template placed → it is kept and listed as the project's, not removed", async () => {
		const update = await updateApplicationFromSameFile({
			sourceXml: catTemplate,
			targetXml: otherCategoryProject,
			editProject: linkTheProjectsCategory({ name: 'PX', index: 0 }),
			editTemplate: gainTheSubFunction,
		})
		expect(update.groups).toEqual(['target-only FunctionCategoryRef', 'added SubFunction'])
		expect(update.links).toEqual(['CAT', 'PX'])
	})

	it('a category another template placed, under which the project also classifies a function of the instance, its own role linking to it → the update reads it as made for the instance and lists its references removed', async () => {
		const update = await updateApplicationFromSameFile({
			sourceXml: catTemplate,
			targetXml: otherCategoryProject,
			editProject: async function classifyTheFunctionUnderPx(context) {
				await linkTheProjectsCategory({ name: 'PX', index: 0 })(context)
				const [placed] = await context.query.getRecordsByTagName('Function')
				const functionUuid = placed?.attributes.find(
					(attribute) => attribute.name === 'uuid',
				)?.value
				if (!functionUuid) throw new Error('no placed function')
				await context.tx.addChild(
					{ tagName: 'FunctionCategory', id: 'category-px' },
					{ tagName: 'FunctionCatRef', attributes: { function: 'S1/Prot', functionUuid } },
				)
			},
			editTemplate: gainTheSubFunction,
		})
		expect([...update.groups].sort()).toEqual([
			'added SubFunction',
			'removed FunctionCatRef',
			'removed FunctionCategoryRef',
		])
		expect(update.links).toEqual(['CAT'])
	})
})

const roleTemplate = fixtureOf('a-template-application-allocated-to-the-role-hmi-pc')
const otherFunctionProject = fixtureOf('a-project-holding-a-function-another-template-placed')

/** The kinds of reference an update lists removed when the template drops them: derived from the constants. */
const KINDS_OF_REFERENCE = [...DISPOSABLE_REFERENCE_TAGS].filter(isOfTheTwentyOne).sort()

function isOfTheTwentyOne(tagName: string): boolean {
	return !KEEP_ON_ORPHAN_REFS.has(tagName) && !BARE_TUPLE_REFERRER_TAGS.has(tagName)
}

describe('an update from a newer template - every kind of reference the project added', () => {
	it('the kinds are the 21 the constants derive → no kind is left out of the cases below', () => {
		expect(KINDS_OF_REFERENCE).toHaveLength(21)
	})

	for (const tagName of KINDS_OF_REFERENCE) {
		it(`a ${tagName} no template reference pairs with, one case per kind of the 21 derived, an update given no base → it is classified target-only`, () => {
			expect(classifyUnpairedReference({ tagName, removalBase: { kind: 'lineage' } })).toBe(
				'target-only',
			)
		})
	}
})

describe('an application updated from a newer template - what else the project added', () => {
	it("a link the project added from the instance to an element another template placed → it is kept and listed as the project's", async () => {
		const update = await updateApplicationFromSameFile({
			sourceXml: catTemplate,
			targetXml: otherFunctionProject,
			editProject: async function referToTheOtherFunction({ query, tx }) {
				const [content] = await query.getRecordsByTagName('FunctionRoleContent')
				if (!content) throw new Error('no content')
				await tx.addChild(content, {
					tagName: 'FunctionRef',
					attributes: {
						function: 'S1/Other',
						functionUuid: 'a0000000-0000-4000-8000-000000000500',
					},
				})
			},
			editTemplate: gainTheSubFunction,
		})
		expect(update.groups).toEqual(['target-only FunctionRef', 'added SubFunction'])
		expect(update.secondGroups).toEqual(['target-only FunctionRef'])
	})

	it('a role the project added to a placed application, an update from a newer template → it stays and is not listed as removed', async () => {
		const update = await updateApplicationFromSameFile({
			sourceXml: catTemplate,
			targetXml: catCat2AndPxProject,
			editProject: async function addTheProjectsRole({ query, tx }) {
				const [application] = await query.getRecordsByTagName('Application')
				if (!application) throw new Error('no application')
				const role = await tx.addChild(application, {
					tagName: 'FunctionRole',
					attributes: { name: 'MINE' },
				})
				await tx.addChild(role, { tagName: 'FunctionRoleContent' })
			},
			editTemplate: gainTheSubFunction,
		})
		expect(update.groups).toEqual(['target-only FunctionRole', 'added SubFunction'])
		expect(update.secondGroups).toEqual(['target-only FunctionRole'])
	})
})

/** The project makes the role its own: it no longer carries the lineage of the template's role. */
async function keepTheRoleAsItsOwn(params: {
	tx: Core.Transaction<Config>
	role: Scl.Ref<'AllocationRole'>
}): Promise<void> {
	await params.tx.update(params.role, { attributes: { templateUuid: '' } })
}

/** The project drops the role the placement made. */
async function dropTheRole(params: {
	tx: Core.Transaction<Config>
	role: Scl.Ref<'AllocationRole'>
}): Promise<void> {
	await params.tx.delete(params.role)
}

type RetireTheRoleTestCase = SclTest.BaseXmlTestCase & {
	targetXml: string
	/** What the project does to the role the placement made, before the update. */
	editRole: (params: {
		tx: Core.Transaction<Config>
		role: Scl.Ref<'AllocationRole'>
	}) => Promise<void>
	/** The groups of the update's report, `<change> <tag>`. */
	expectedGroups: string[]
}

/**
 * Places the application, has the project keep or drop the role the placement made, then updates the application
 * from the template, which no longer holds the role: the groups the update lists are asserted, the document it
 * leaves is the case's export.
 */
async function updateApplicationRetiringTheRole({
	testCase,
	source,
	target,
}: SclTest.ActParams<RetireTheRoleTestCase>): Promise<SclTest.ActResult> {
	if (!target) throw new Error('target required')
	function lifecycleOf(params: {
		query: typeof source.query
		scenario: 'instantiate' | 'template'
	}): LifecycleTarget {
		return {
			verb: 'asd',
			sourceQuery: params.query,
			ref: { tagName: 'Application', id: 'application' },
			anchor: { tagName: 'Substation', id: 'substation' },
			scenario: params.scenario,
		}
	}
	await reportAndApply({
		document: target,
		lifecycle: lifecycleOf({ query: source.query, scenario: 'instantiate' }),
	})
	await target.transaction(async function editTheRole(tx) {
		const [role] = await target.query.getRecordsByTagName('AllocationRole')
		if (!role) throw new Error('the placement made no role')
		await testCase.editRole({ tx, role })
	})
	await source.transaction(async function retireTheRole(tx) {
		await tx.delete({ tagName: 'AllocationRoleRef', id: 'role-ref' })
		await tx.delete({ tagName: 'AllocationRole', id: 'allocation-role' })
	})
	const { report } = await reportAndApply({
		document: target,
		lifecycle: lifecycleOf({ query: source.query, scenario: 'template' }),
	})
	expect(listGroups(report)).toEqual(testCase.expectedGroups)
	return { assertOn: 'target' as const }
}

describe('an application updated from a newer template - a role the template retires', () => {
	const testCases: SclTest.TestCases<RetireTheRoleTestCase> = {
		"a shared role the template retires and the project keeps, the application's allocation to it → the allocation is kept and listed as the project's":
			{
				sourceXml: roleTemplate,
				targetXml: catAndCat2Project,
				editRole: keepTheRoleAsItsOwn,
				expectedGroups: ['target-only AllocationRoleRef', 'target-only FunctionRef'],
				expectedQueries: [
					'//v2019C1:Application/v2019C1:AllocationRoleRef',
					'//v2019C1:AllocationRole[@name="HMI_PC"]',
				],
			},
		'a shared role the template retires, the role dropped by the project too → the allocation is removed with it':
			{
				sourceXml: roleTemplate,
				targetXml: catAndCat2Project,
				editRole: dropTheRole,
				expectedGroups: [],
				unexpectedQueries: ['//v2019C1:AllocationRoleRef', '//v2019C1:AllocationRole'],
			},
	}

	runSclTestCases.withExport({ testCases, act: updateApplicationRetiringTheRole })
})
