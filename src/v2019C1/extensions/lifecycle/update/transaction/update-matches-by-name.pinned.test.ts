/// <reference types="vite/client" />
import isdTemplateRevised from '../../integration/ied/fixtures/isd-template-of-a-bay-controller-revised.xml?raw'
import {
	mappingsOf,
	updateFromTheSameTemplate,
} from './__tests__/update-matches-by-name-test-steps'
import projectNorthWithAFixSub1 from './fixtures/project-north-with-bcu1-and-a-fix-sub1-subscribing-to-it.xml?raw'

import { toRef } from '@dialecte/core/helpers'
import { describe, expect, it } from 'vitest'

import { readAttribute } from '@/v2019C1/helpers'
import { runSclTestCases } from '@/v2019C1/test'

import type { DocumentEdit } from './__tests__/category-links-test-steps.types'
import type { ReadMapping } from './__tests__/update-matches-by-name-test-steps.types'
import type { SclTest } from '@/v2019C1/test'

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
const projectWithAnotherApplication = fixtureOf(
	'a-project-with-a-substation-and-a-second-application-holding-the-role-extra',
)
const categoryTemplate = fixtureOf('a-template-application-linking-the-category-cat')
const projectWithSubCategory = fixtureOf(
	'a-project-holding-the-category-cat-with-a-sub-category-sc',
)

/** The newer template gains a role EXTRA in its application. */
async function gainTheRoleExtra({ tx }: Parameters<DocumentEdit>[0]): Promise<void> {
	const role = await tx.addChild(
		{ tagName: 'Application', id: 'application' },
		{
			tagName: 'FunctionRole',
			attributes: { name: 'EXTRA', uuid: 'a0000000-0000-4000-8000-000000000400' },
		},
	)
	await tx.addChild(role, { tagName: 'FunctionRoleContent', attributes: {} })
}

/** The newer template gains a sub-category SC in its category CAT. */
async function gainTheSubCategorySc({ tx }: Parameters<DocumentEdit>[0]): Promise<void> {
	await tx.addChild(
		{ tagName: 'FunctionCategory', id: 'category' },
		{
			tagName: 'SubCategory',
			attributes: { name: 'SC', uuid: 'a0000000-0000-4000-8000-000000000600' },
		},
	)
}

/** The project adds an element to its placed application HMI. */
function projectAddsToTheApplication(params: {
	tagName: 'FunctionRole' | 'FunctionalVariant'
	attributes: Record<string, string>
}): DocumentEdit {
	return async function addToTheApplication({ query, tx }) {
		const applications = await query.getRecordsByTagName('Application')
		const placed = applications.find(
			(application) =>
				readAttribute({ record: application, name: 'name', defaults: 'none' }) === 'HMI',
		)
		if (!placed) throw new Error('no placed application')
		const added = await tx.addChild(toRef(placed) as never, params as never)
		if (params.tagName === 'FunctionRole') {
			await tx.addChild(added as never, { tagName: 'FunctionRoleContent', attributes: {} } as never)
		}
	}
}

const MATCH_KIND = 'match'

/** The mappings of a report that are a match choice. */
function matchChoicesOf(mappings: ReadMapping[]): ReadMapping[] {
	return mappings.filter((mapping) => mapping.kind === MATCH_KIND)
}

describe('an update from a newer template, a same-named element of the project - what no match choice is offered for', () => {
	it('an element of the project that carries a templateUuid or an originUuid and the name of one the template adds → no match choice is offered', async () => {
		const lineages: Record<string, string>[] = [
			{ templateUuid: 'c0000000-0000-4000-8000-000000000001' },
			{ originUuid: 'c0000000-0000-4000-8000-000000000002' },
		]
		for (const lineage of lineages) {
			const update = await updateFromTheSameTemplate({
				sourceXml: roleTemplate,
				targetXml: plainProject,
				editTemplate: gainTheRoleExtra,
				editProject: projectAddsToTheApplication({
					tagName: 'FunctionRole',
					attributes: { name: 'EXTRA', ...lineage },
				}),
			})
			expect(matchChoicesOf(update.mappings), JSON.stringify(lineage)).toEqual([])
			expect(update.groups, JSON.stringify(lineage)).toContain('added FunctionRole')
			expect(update.error, JSON.stringify(lineage)).toBeUndefined()
		}
	})

	it('an element of another tag with the same name as one the template adds → no match choice is offered', async () => {
		const update = await updateFromTheSameTemplate({
			sourceXml: roleTemplate,
			targetXml: plainProject,
			editTemplate: gainTheRoleExtra,
			editProject: projectAddsToTheApplication({
				tagName: 'FunctionalVariant',
				attributes: { name: 'EXTRA' },
			}),
		})
		expect(matchChoicesOf(update.mappings)).toEqual([])
		expect(update.groups).toEqual(['added FunctionRole', 'target-only FunctionalVariant'])
		expect([...update.roleNames].sort()).toEqual(['EXTRA', 'ROOT'])
	})

	it('an element of the same tag and name under another parent → no match choice is offered', async () => {
		const update = await updateFromTheSameTemplate({
			sourceXml: roleTemplate,
			targetXml: projectWithAnotherApplication,
			editTemplate: gainTheRoleExtra,
		})
		expect(matchChoicesOf(update.mappings)).toEqual([])
		expect(update.groups).toEqual(['added FunctionRole'])
		expect([...update.roleNames].sort()).toEqual(['EXTRA', 'ROOT'])
	})

	it('an element under a project-owned element with the name of one the template adds → no match choice is offered and it is paired once', async () => {
		const update = await updateFromTheSameTemplate({
			sourceXml: categoryTemplate,
			targetXml: projectWithSubCategory,
			editTemplate: gainTheSubCategorySc,
		})
		expect(matchChoicesOf(update.mappings)).toEqual([])
		expect(update.groups).toEqual([])
		expect(update.operations).toBe(0)
		expect(update.secondGroups).toEqual([])
	})

	it('a fork of the same file with a same-named element → no match choice is offered', async () => {
		const update = await updateFromTheSameTemplate({
			sourceXml: roleTemplate,
			targetXml: plainProject,
			scenario: 'fork',
			editTemplate: gainTheRoleExtra,
			editProject: projectAddsToTheApplication({
				tagName: 'FunctionRole',
				attributes: { name: 'EXTRA' },
			}),
		})
		expect(matchChoicesOf(update.mappings)).toEqual([])
		expect(update.groups).toEqual(['added FunctionRole', 'target-only FunctionRole'])
	})
})

describe('an IED updated from a newer specification - the key pass pairs and no match choice is offered', () => {
	// the revised specification gives the bay controller its protection and drops a function: the IED walk the key pass runs in
	const testCases: SclTest.TestCases = {
		'an IED update with a same-named element → no match choice is offered and the key pass pairs as before':
			{
				sourceXml: isdTemplateRevised,
				targetXml: projectNorthWithAFixSub1,
			},
	}

	async function act({
		project,
		target,
	}: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const imported = await project.importFile(
			new File([isdTemplateRevised], 'BCU_Template.isd', { type: 'text/xml' }),
		)
		const sourceQuery = project.openDocument(imported.documentId).query
		const [specification] = await sourceQuery.findByAttributes({
			tagName: 'IED',
			attributes: { name: 'SPECIFICATION' },
		})
		const [bcu1] = await target.query.findByAttributes({
			tagName: 'IED',
			attributes: { name: 'BCU1' },
		})
		const root = await target.query.getRoot()
		if (!specification || !bcu1) throw new Error('no IED')
		const report = await target.query.lifecycle.report({
			verb: 'ied',
			sourceQuery,
			ref: { tagName: 'IED', id: specification.id },
			anchor: { tagName: 'SCL', id: root.id },
			scenario: 'template',
			targetInstance: { tagName: 'IED', id: bcu1.id },
		})
		expect(matchChoicesOf(mappingsOf(report))).toEqual([])
		expect(report.instances.length).toBeGreaterThan(0)
	}

	runSclTestCases.withoutExport({ testCases, act })
})
