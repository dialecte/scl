/// <reference types="vite/client" />
import {
	addRole,
	addUnder,
	addVariantGroup,
	expectOneMatchByDefault,
	findNamed,
	namedIn,
	ORIGIN_UUID,
	pickOnlyThe,
	updateWithVerb,
} from './__tests__/update-matches-by-name-verbs-steps'

import { describe, expect, it } from 'vitest'

import { readAttribute } from '@/v2019C1/helpers'

import type { DocumentEdit } from './__tests__/category-links-test-steps.types'

/** The fixtures of this file, whole documents read as they are. */
const FIXTURES: Readonly<Record<string, string>> = import.meta.glob<string>(
	'./fixtures/matches-by-name/*.xml',
	{ query: '?raw', import: 'default', eager: true },
)

function fixtureOf(name: string): string {
	return FIXTURES[`./fixtures/matches-by-name/${name}.xml`] ?? ''
}

const roleTemplate = fixtureOf('a-template-application-holding-the-role-root')
const categoryTemplate = fixtureOf('a-template-application-linking-the-category-cat')
const projectWithCategory = fixtureOf('a-project-holding-the-category-cat-with-a-sub-category-sc')
const plainProject = fixtureOf('a-project-with-a-substation')
const bayTemplate = fixtureOf('a-template-substation-whose-bay-holds-the-function-prot')
const levelProject = fixtureOf('a-project-with-a-level-without-a-bay')
const functionTemplate = fixtureOf('a-template-function-prot-holding-a-logical-node')

const EXTRA_UUID = 'a0000000-0000-4000-8000-000000000400'
const OTHER_UUID = 'a0000000-0000-4000-8000-000000000401'
const CATEGORY_UUID = 'a0000000-0000-4000-8000-000000000200'

/** The newer template gains the given roles in its application. */
function templateGainsRoles(
	roles: {
		name: string
		uuid: string
		link?: { functionCategory: string; functionCategoryUuid: string }
	}[],
): DocumentEdit {
	return async function gainRoles({ tx }) {
		for (const role of roles) {
			await addRole({ tx, parent: { tagName: 'Application', id: 'application' } as never, ...role })
		}
	}
}

/** The project made the given roles of its own in its placed application: no lineage. */
function projectMakesRoles(
	roles: { name: string; link?: 'the link of the placed role' }[],
): DocumentEdit {
	return async function makeRoles({ query, tx }) {
		const placed = await findNamed({ query, tagName: 'Application', name: 'HMI' })
		const [placedLink] = await query.getRecordsByTagName('FunctionCategoryRef')
		const link = placedLink && {
			functionCategory: readAttribute({
				record: placedLink,
				name: 'functionCategory',
				defaults: 'none',
			}),
			functionCategoryUuid: readAttribute({
				record: placedLink,
				name: 'functionCategoryUuid',
				defaults: 'none',
			}),
		}
		for (const role of roles) {
			await addRole({ tx, parent: placed, name: role.name, link: role.link ? link : undefined })
		}
	}
}

describe('an application updated from a newer template adding what the project made, the pair carries its references and children', () => {
	it("a role the project made, the newer template's role holding a link to a category → the template's link pairs with the project's link to that category and is not added beside it", async () => {
		const update = await updateWithVerb({
			verb: 'asd',
			sourceXml: categoryTemplate,
			targetXml: projectWithCategory,
			watch: ['FunctionRole', 'FunctionCategoryRef'],
			editProject: projectMakesRoles([{ name: 'EXTRA', link: 'the link of the placed role' }]),
			editTemplate: templateGainsRoles([
				{
					name: 'EXTRA',
					uuid: EXTRA_UUID,
					link: { functionCategory: 'TEMPLATE/CAT', functionCategoryUuid: CATEGORY_UUID },
				},
			]),
		})
		expect(update.error).toBeUndefined()
		const [projectRole] = namedIn({ reads: update.before, tagName: 'FunctionRole', name: 'EXTRA' })
		const projectLinks = update.before.filter(
			(read) =>
				read.tagName === 'FunctionCategoryRef' &&
				read.ancestors.some((ancestor) => ancestor.id === projectRole?.id),
		)
		expect(projectLinks).toHaveLength(1)
		expect(update.offered).toHaveLength(1)
		expect(update.offered[0]).toMatchObject({
			tagName: 'FunctionRole',
			kind: 'match',
			reason: 'name',
			landing: 'existing',
			existingId: projectRole?.id,
		})
		// the link pairs with the project's: neither added beside it nor left as the project's own to keep
		expect(update.offeredGroups).not.toContain('added FunctionRole')
		expect(update.offeredGroups).not.toContain('added FunctionCategoryRef')
		expect(update.offeredGroups).not.toContain('target-only FunctionCategoryRef')
		const linksAfter = update.after.filter(
			(read) =>
				read.tagName === 'FunctionCategoryRef' &&
				read.ancestors.some((ancestor) => ancestor.id === projectRole?.id),
		)
		expect(linksAfter.map((link) => link.id)).toEqual(projectLinks.map((link) => link.id))
		expect(linksAfter[0]?.linkedUuid).toBe(projectLinks[0]?.linkedUuid)
		expect(update.againGroups).toEqual([])
	})

	it('a function the project made with the name of a function the newer template adds under a placed bay → one match choice selected by default', async () => {
		const update = await updateWithVerb({
			verb: 'ssd',
			sourceXml: bayTemplate,
			targetXml: levelProject,
			watch: ['Function'],
			editProject: async function projectMakesFunction({ query, tx }) {
				const bay = await findNamed({ query, tagName: 'Bay', name: 'B1' })
				await addUnder({ tx, parent: bay, tagName: 'Function', attributes: { name: 'EXTRA' } })
			},
			editTemplate: async function templateGainsFunction({ tx }) {
				await addUnder({
					tx,
					parent: { tagName: 'Bay', id: 'bay' } as never,
					tagName: 'Function',
					attributes: { name: 'EXTRA', uuid: EXTRA_UUID },
				})
			},
		})
		expectOneMatchByDefault({
			update,
			tagName: 'Function',
			name: 'EXTRA',
			templateUuid: EXTRA_UUID,
		})
	})

	it('a sub-function the project made with the name of one the newer function template adds → one match choice selected by default', async () => {
		const update = await updateWithVerb({
			verb: 'fsd',
			sourceXml: functionTemplate,
			targetXml: plainProject,
			watch: ['SubFunction'],
			editProject: async function projectMakesSubFunction({ query, tx }) {
				const placed = await findNamed({ query, tagName: 'Function', name: 'Prot' })
				await addUnder({
					tx,
					parent: placed,
					tagName: 'SubFunction',
					attributes: { name: 'EXTRA' },
				})
			},
			editTemplate: async function templateGainsSubFunction({ tx }) {
				await addUnder({
					tx,
					parent: { tagName: 'FunctionTemplate', id: 'function' } as never,
					tagName: 'SubFunctionTemplate',
					attributes: { name: 'EXTRA', uuid: EXTRA_UUID },
				})
			},
		})
		// offered under the tag the element carries in the project, not the template's
		expectOneMatchByDefault({
			update,
			tagName: 'SubFunction',
			name: 'EXTRA',
			templateUuid: EXTRA_UUID,
		})
	})

	it('an equipment the project made with the name of one the newer substation template adds in a placed bay → one match choice selected by default', async () => {
		const update = await updateWithVerb({
			verb: 'ssd',
			sourceXml: bayTemplate,
			targetXml: levelProject,
			watch: ['ConductingEquipment'],
			editProject: async function projectMakesEquipment({ query, tx }) {
				const bay = await findNamed({ query, tagName: 'Bay', name: 'B1' })
				await addUnder({
					tx,
					parent: bay,
					tagName: 'ConductingEquipment',
					attributes: { name: 'Q1', type: 'CBR' },
				})
			},
			editTemplate: async function templateGainsEquipment({ tx }) {
				await addUnder({
					tx,
					parent: { tagName: 'Bay', id: 'bay' } as never,
					tagName: 'ConductingEquipment',
					attributes: { name: 'Q1', type: 'CBR', uuid: EXTRA_UUID },
				})
			},
		})
		expectOneMatchByDefault({
			update,
			tagName: 'ConductingEquipment',
			name: 'Q1',
			templateUuid: EXTRA_UUID,
		})
	})

	it("a matched group of variants whose children share names with the template's children → every pair is one more choice and none is added", async () => {
		const update = await updateWithVerb({
			verb: 'asd',
			sourceXml: roleTemplate,
			targetXml: plainProject,
			watch: ['FunctionalVariantGroup', 'FunctionalVariant'],
			editProject: async function projectMakesGroup({ query, tx }) {
				const placed = await findNamed({ query, tagName: 'Application', name: 'HMI' })
				await addVariantGroup({ tx, parent: placed, lineage: false })
			},
			editTemplate: async function templateGainsGroup({ tx }) {
				await addVariantGroup({
					tx,
					parent: { tagName: 'Application', id: 'application' } as never,
					lineage: true,
				})
			},
		})
		expect(update.error).toBeUndefined()
		expect(update.offered.map((choice) => choice.tagName).sort()).toEqual([
			'FunctionalVariant',
			'FunctionalVariant',
			'FunctionalVariantGroup',
		])
		for (const choice of update.offered) {
			expect(choice).toMatchObject({
				kind: 'match',
				reason: 'name',
				ambiguous: false,
				canCreate: true,
				landing: 'existing',
			})
			expect(update.before.map((read) => read.id)).toContain(choice.existingId)
		}
		expect(update.offeredGroups.filter((group) => group.startsWith('added'))).toEqual([])
		expect(update.after.filter((read) => read.tagName === 'FunctionalVariantGroup')).toHaveLength(1)
		expect(update.after.filter((read) => read.tagName === 'FunctionalVariant')).toHaveLength(2)
		for (const read of update.after) {
			expect(read.templateUuid, `${read.tagName} ${read.name}`).not.toBe('')
			expect(read.originUuid, `${read.tagName} ${read.name}`).not.toBe('')
		}
		expect(update.after.map((read) => read.id).sort()).toEqual(
			update.before.map((read) => read.id).sort(),
		)
	})

	it('one pair chosen and one declined in the same resolution → each is applied as given', async () => {
		const update = await updateWithVerb({
			verb: 'asd',
			sourceXml: roleTemplate,
			targetXml: plainProject,
			watch: ['FunctionRole'],
			editProject: projectMakesRoles([{ name: 'EXTRA' }, { name: 'OTHER' }]),
			editTemplate: templateGainsRoles([
				{ name: 'EXTRA', uuid: EXTRA_UUID },
				{ name: 'OTHER', uuid: OTHER_UUID },
			]),
			choose: pickOnlyThe({ tagName: 'FunctionRole', name: 'EXTRA' }),
		})
		expect(update.error).toBeUndefined()
		expect(update.offered).toHaveLength(2)
		expect(update.chosen.map((choice) => choice.landing).sort()).toEqual(['create', 'existing'])
		expect(update.chosenGroups.filter((group) => group === 'added FunctionRole')).toHaveLength(1)
		const [chosenRole] = namedIn({ reads: update.before, tagName: 'FunctionRole', name: 'EXTRA' })
		const [declinedRole] = namedIn({ reads: update.before, tagName: 'FunctionRole', name: 'OTHER' })
		const roles = update.after.filter((read) => read.tagName === 'FunctionRole')
		expect(roles.find((role) => role.id === chosenRole?.id)).toMatchObject({
			name: 'EXTRA',
			templateUuid: EXTRA_UUID,
			originUuid: ORIGIN_UUID,
		})
		expect(roles.find((role) => role.id === declinedRole?.id)).toMatchObject({
			name: 'OTHER',
			templateUuid: '',
			originUuid: '',
		})
		const added = roles.find((role) => role.templateUuid === OTHER_UUID)
		expect(added?.id).not.toBe(declinedRole?.id)
		expect(added?.name.startsWith('OTHER')).toBe(true)
		expect(added?.name).not.toBe('OTHER')
		expect(namedIn({ reads: roles, tagName: 'FunctionRole', name: 'EXTRA' })).toHaveLength(1)
		expect(roles.filter((role) => role.name.startsWith('ROOT'))).toHaveLength(1)
		expect(roles).toHaveLength(4)
	})

	it('a name-paired element → the report warns it paired by key, with the key name=<name>', async () => {
		const update = await updateWithVerb({
			verb: 'asd',
			sourceXml: roleTemplate,
			targetXml: plainProject,
			watch: ['FunctionRole'],
			editProject: projectMakesRoles([{ name: 'EXTRA' }]),
			editTemplate: templateGainsRoles([{ name: 'EXTRA', uuid: EXTRA_UUID }]),
		})
		const [projectRole] = namedIn({ reads: update.before, tagName: 'FunctionRole', name: 'EXTRA' })
		expect(update.error).toBeUndefined()
		expect(
			update.offeredWarnings.filter((warning) => warning.code === 'element-paired-by-key'),
		).toEqual([{ code: 'element-paired-by-key', referenceId: projectRole?.id, key: 'name=EXTRA' }])
	})
})
