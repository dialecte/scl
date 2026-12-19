/// <reference types="vite/client" />
import {
	carriesOriginUuid,
	projectMakes,
	REFUSAL_CODES,
	templateGains,
	updateRefused,
} from './__tests__/update-matches-by-name-candidates-steps'
import {
	ORIGIN_UUID,
	namedIn,
	updateWithVerb,
} from './__tests__/update-matches-by-name-verbs-steps'

import { describe, expect, it } from 'vitest'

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
const bayTemplate = fixtureOf('a-template-substation-whose-bay-holds-the-function-prot')
const levelProject = fixtureOf('a-project-with-a-level-without-a-bay')
const functionTemplate = fixtureOf('a-template-function-prot-holding-a-logical-node')

const EXTRA_UUID = 'a0000000-0000-4000-8000-000000000400'
const SECOND_UUID = 'a0000000-0000-4000-8000-000000000401'
const GROUP_UUID = 'a0000000-0000-4000-8000-000000000500'
const VARIANT_UUID = 'a0000000-0000-4000-8000-000000000501'

const placedApplication = { tagName: 'Application', name: 'HMI' } as const
const templateApplication = { tagName: 'Application', id: 'application' } as const
const role = { tagName: 'FunctionRole', name: 'EXTRA' } as const

/** The project made two roles of the name EXTRA, the newer template adds one. */
const twoRolesOfTheName = {
	verb: 'asd',
	sourceXml: roleTemplate,
	targetXml: plainProject,
	watch: ['FunctionRole'],
	editProject: projectMakes({ under: placedApplication, made: [role, role] }),
	editTemplate: templateGains({
		under: templateApplication,
		made: [{ ...role, uuid: EXTRA_UUID, originUuid: ORIGIN_UUID }],
	}),
} as const

/** The consumer gives the one choice offered the candidate that is not the first one listed. */
function pickTheSecondCandidate(params: { offered: OfferedMapping[] }): DecisionMappings {
	const [choice] = params.offered
	const picked = choice?.candidateIds[1]
	if (!choice || !picked) return new Map()
	return new Map([[choice.id, { existing: { tagName: 'FunctionRole', id: picked } as never }]])
}

describe('an update offering a template element that two project elements share the name of', () => {
	it('two roles of the project with the name of the role the template adds → no default and the choice is undecided, and apply is refused with nothing written', async () => {
		const update = await updateRefused(twoRolesOfTheName)
		const [first, second] = update.before.filter((held) => held.name === 'EXTRA')
		expect(update.offered).toHaveLength(1)
		expect(update.offered[0]).toMatchObject({
			tagName: 'FunctionRole',
			kind: 'match',
			reason: 'name',
			ambiguous: true,
			locked: false,
			canCreate: true,
			landing: 'none',
			existingId: undefined,
		})
		expect([...(update.offered[0]?.candidateIds ?? [])].sort()).toEqual(
			[first?.id, second?.id].sort(),
		)
		expect(update.needsDecisions).toBe(true)
		expect(update.error).toBe(REFUSAL_CODES.undecided)
		expect(update.stage).toBe('apply')
		expect(update.stagedWhenRefused).toBe(0)
		expect(update.after).toEqual(update.before)
	})

	it('two candidates, the consumer picks one → the picked one carries templateUuid and originUuid and the other is untouched', async () => {
		const update = await updateWithVerb({
			...twoRolesOfTheName,
			choose: pickTheSecondCandidate,
		})
		expect(update.error).toBeUndefined()
		expect(update.offered).toHaveLength(1)
		const [choice] = update.offered
		const [picked] = (choice?.candidateIds ?? []).slice(1)
		const [other] = (choice?.candidateIds ?? []).slice(0, 1)
		expect(update.chosen[0]).toMatchObject({ landing: 'existing', existingId: picked })
		expect(update.chosenGroups).not.toContain('added FunctionRole')
		const roles = namedIn({ reads: update.after, tagName: 'FunctionRole', name: 'EXTRA' })
		expect(roles).toHaveLength(2)
		expect(roles.find((held) => held.id === picked)).toMatchObject({
			templateUuid: EXTRA_UUID,
			originUuid: ORIGIN_UUID,
		})
		expect(roles.find((held) => held.id === other)).toMatchObject({
			templateUuid: '',
			originUuid: '',
		})
		expect(update.after.map((held) => held.id).sort()).toEqual(
			update.before.map((held) => held.id).sort(),
		)
		expect(update.againOffered).toEqual([])
	})

	it('an ambiguous child under a chosen parent → apply is refused and the choice stays undecided', async () => {
		const variant = { tagName: 'FunctionalVariant', name: 'A' } as const
		const group = { tagName: 'FunctionalVariantGroup', name: 'GROUP' } as const
		const update = await updateRefused({
			verb: 'asd',
			sourceXml: roleTemplate,
			targetXml: plainProject,
			watch: ['FunctionalVariantGroup', 'FunctionalVariant'],
			editProject: projectMakes({
				under: placedApplication,
				made: [{ ...group, children: [variant, variant] }],
			}),
			editTemplate: templateGains({
				under: templateApplication,
				made: [
					{
						...group,
						uuid: GROUP_UUID,
						originUuid: ORIGIN_UUID,
						children: [{ ...variant, uuid: VARIANT_UUID, originUuid: ORIGIN_UUID }],
					},
				],
			}),
			// the consumer confirms the parent: the child it holds twice is still not its call to skip
			choose: function confirmTheGroup({ offered, before }) {
				const [held] = before.filter((element) => element.tagName === 'FunctionalVariantGroup')
				const parent = offered.find((choice) => choice.tagName === 'FunctionalVariantGroup')
				if (!parent || !held) return new Map()
				return new Map([
					[parent.id, { existing: { tagName: 'FunctionalVariantGroup', id: held.id } as never }],
				])
			},
		})
		const heldVariants = update.before.filter((held) => held.tagName === 'FunctionalVariant')
		expect(heldVariants).toHaveLength(2)
		const parentChoice = update.chosen.find((choice) => choice.tagName === 'FunctionalVariantGroup')
		expect(parentChoice).toMatchObject({ landing: 'existing', ambiguous: false })
		const childChoice = update.chosen.find((choice) => choice.tagName === 'FunctionalVariant')
		expect(childChoice).toMatchObject({
			kind: 'match',
			ambiguous: true,
			landing: 'none',
			existingId: undefined,
		})
		expect([...(childChoice?.candidateIds ?? [])].sort()).toEqual(
			heldVariants.map((held) => held.id).sort(),
		)
		expect(update.error).toBe(REFUSAL_CODES.undecided)
		expect(update.stage).toBe('apply')
		expect(update.stagedWhenRefused).toBe(0)
		expect(update.after).toEqual(update.before)
	})

	it('two ids choosing the same candidate → refused before anything is written, the second id as not a candidate (the first choice takes it)', async () => {
		const update = await updateRefused({
			verb: 'asd',
			sourceXml: roleTemplate,
			targetXml: plainProject,
			watch: ['FunctionRole'],
			editProject: projectMakes({ under: placedApplication, made: [role, role] }),
			editTemplate: templateGains({
				under: templateApplication,
				made: [
					{ ...role, uuid: EXTRA_UUID, originUuid: ORIGIN_UUID },
					{ ...role, uuid: SECOND_UUID, originUuid: ORIGIN_UUID },
				],
			}),
			choose: function chooseTheFirstTwice({ offered, before }) {
				const [candidate] = before.filter((held) => held.name === 'EXTRA')
				return new Map(
					offered.map((choice) => [
						choice.id,
						{ existing: { tagName: 'FunctionRole', id: candidate?.id } as never },
					]),
				)
			},
		})
		expect(update.offered).toHaveLength(2)
		for (const choice of update.offered) expect(choice).toMatchObject({ ambiguous: true })
		expect(update.error).toBe(REFUSAL_CODES.notACandidate)
		expect(update.stagedWhenRefused ?? 0).toBe(0)
		expect(update.after).toEqual(update.before)
	})

	it('a match choice given a value that names no candidate → refused before anything is written, as a choice that is not a candidate', async () => {
		const update = await updateRefused({
			verb: 'asd',
			sourceXml: roleTemplate,
			targetXml: plainProject,
			watch: ['FunctionRole'],
			editProject: projectMakes({
				under: placedApplication,
				made: [role, { tagName: 'FunctionRole', name: 'OTHER' }],
			}),
			editTemplate: templateGains({
				under: templateApplication,
				made: [{ ...role, uuid: EXTRA_UUID, originUuid: ORIGIN_UUID }],
			}),
			// a role of the project that is not named EXTRA is no candidate of the template's EXTRA
			choose: function chooseAnotherRole({ offered, before }) {
				const [other] = before.filter((held) => held.name === 'OTHER')
				const [choice] = offered
				if (!choice || !other) return new Map()
				return new Map([
					[choice.id, { existing: { tagName: 'FunctionRole', id: other.id } as never }],
				])
			},
		})
		const [other] = update.before.filter((held) => held.name === 'OTHER')
		expect(update.offered).toHaveLength(1)
		expect(update.offered[0]?.candidateIds).not.toContain(other?.id)
		expect(update.error).toBe(REFUSAL_CODES.notACandidate)
		expect(update.stagedWhenRefused ?? 0).toBe(0)
		expect(update.after).toEqual(update.before)
	})
})

describe('an update from a template composing a function, a function gained in a bay, a sub-function and an equipment', () => {
	it('a placed application composing a function, the project made a same-named element under it → one match choice selected by default', async () => {
		const update = await updateWithVerb({
			verb: 'asd',
			sourceXml: roleTemplate,
			targetXml: plainProject,
			watch: ['SubFunction'],
			editProject: projectMakes({
				under: { tagName: 'Function', name: 'Prot' },
				made: [{ tagName: 'SubFunction', name: 'EXTRA' }],
			}),
			editTemplate: templateGains({
				under: { tagName: 'Function', id: 'function' },
				made: [{ tagName: 'SubFunction', name: 'EXTRA', uuid: EXTRA_UUID }],
			}),
		})
		const [projectElement] = namedIn({
			reads: update.before,
			tagName: 'SubFunction',
			name: 'EXTRA',
		})
		expect(update.error).toBeUndefined()
		expect(update.offered).toHaveLength(1)
		expect(update.offered[0]).toMatchObject({
			tagName: 'SubFunction',
			kind: 'match',
			reason: 'name',
			ambiguous: false,
			canCreate: true,
			landing: 'existing',
			existingId: projectElement?.id,
		})
		expect(update.offeredGroups).not.toContain('added SubFunction')
		const held = namedIn({ reads: update.after, tagName: 'SubFunction', name: 'EXTRA' })
		expect(held).toHaveLength(1)
		expect(held[0]).toMatchObject({ id: projectElement?.id, templateUuid: EXTRA_UUID })
	})

	it("a declined gained-function match in a placed bay → the template's function is added named apart, the project's is untouched, and a second update offers nothing new", async () => {
		const update = await updateWithVerb({
			verb: 'ssd',
			sourceXml: bayTemplate,
			targetXml: levelProject,
			watch: ['Function'],
			editProject: projectMakes({
				under: { tagName: 'Bay', name: 'B1' },
				made: [{ tagName: 'Function', name: 'EXTRA' }],
			}),
			editTemplate: templateGains({
				under: { tagName: 'Bay', id: 'bay' },
				made: [{ tagName: 'Function', name: 'EXTRA', uuid: EXTRA_UUID }],
			}),
			choose: function declineEveryChoice({ offered }) {
				return new Map(offered.map((choice) => [choice.id, { create: {} }]))
			},
		})
		expect(update.error).toBeUndefined()
		expect(update.offered).toHaveLength(1)
		expect(update.chosen[0]).toMatchObject({ landing: 'create' })
		expect(update.chosenGroups).toContain('added Function')
		const [projectFunction] = namedIn({ reads: update.before, tagName: 'Function', name: 'EXTRA' })
		const kept = update.after.find((held) => held.id === projectFunction?.id)
		expect(kept).toMatchObject({ name: 'EXTRA', templateUuid: '' })
		const added = update.after.find((held) => held.templateUuid === EXTRA_UUID)
		expect(added?.id).not.toBe(projectFunction?.id)
		expect(added?.name.startsWith('EXTRA')).toBe(true)
		expect(added?.name).not.toBe('EXTRA')
		expect(update.againOffered).toEqual([])
		expect(update.againGroups.filter((group) => group.startsWith('added'))).toEqual([])
	})
})

describe('the pairs of a sub-function, a function and an equipment, as a second update reads them', () => {
	it('the tags of those pairs carry templateUuid and no originUuid in the definition → the pair writes the template lineage that the tag has', () => {
		for (const tagName of ['SubFunction', 'Function', 'ConductingEquipment']) {
			expect(carriesOriginUuid(tagName), tagName).toBe(false)
		}
		expect(carriesOriginUuid('FunctionRole')).toBe(true)
	})

	it('a sub-function the project made with the name of one the template adds, applied and updated again → it carries the templateUuid and the second report is empty', async () => {
		const update = await updateWithVerb({
			verb: 'fsd',
			sourceXml: functionTemplate,
			targetXml: plainProject,
			watch: ['SubFunction'],
			editProject: projectMakes({
				under: { tagName: 'Function', name: 'Prot' },
				made: [{ tagName: 'SubFunction', name: 'EXTRA' }],
			}),
			editTemplate: templateGains({
				under: { tagName: 'FunctionTemplate', id: 'function' },
				made: [{ tagName: 'SubFunctionTemplate', name: 'EXTRA', uuid: EXTRA_UUID }],
			}),
		})
		expect(update.error).toBeUndefined()
		const held = namedIn({ reads: update.after, tagName: 'SubFunction', name: 'EXTRA' })
		expect(held).toHaveLength(1)
		expect(held[0]).toMatchObject({ templateUuid: EXTRA_UUID, originUuid: '' })
		expect(update.againGroups).toEqual([])
		expect(update.againOffered).toEqual([])
	})

	it('a function the project made in a placed bay with the name of one the template gains, applied and updated again → it carries the templateUuid and the second report is empty', async () => {
		const update = await updateWithVerb({
			verb: 'ssd',
			sourceXml: bayTemplate,
			targetXml: levelProject,
			watch: ['Function'],
			editProject: projectMakes({
				under: { tagName: 'Bay', name: 'B1' },
				made: [{ tagName: 'Function', name: 'EXTRA' }],
			}),
			editTemplate: templateGains({
				under: { tagName: 'Bay', id: 'bay' },
				made: [{ tagName: 'Function', name: 'EXTRA', uuid: EXTRA_UUID }],
			}),
		})
		expect(update.error).toBeUndefined()
		const held = namedIn({ reads: update.after, tagName: 'Function', name: 'EXTRA' })
		expect(held).toHaveLength(1)
		expect(held[0]).toMatchObject({ templateUuid: EXTRA_UUID, originUuid: '' })
		expect(update.againGroups).toEqual([])
		expect(update.againOffered).toEqual([])
	})

	it('an equipment the project made in a placed bay with the name of one the template gains, applied and updated again → it carries the templateUuid and the second report is empty', async () => {
		const update = await updateWithVerb({
			verb: 'ssd',
			sourceXml: bayTemplate,
			targetXml: levelProject,
			watch: ['ConductingEquipment'],
			editProject: projectMakes({
				under: { tagName: 'Bay', name: 'B1' },
				made: [{ tagName: 'ConductingEquipment', name: 'Q1', type: 'CBR' }],
			}),
			editTemplate: templateGains({
				under: { tagName: 'Bay', id: 'bay' },
				made: [{ tagName: 'ConductingEquipment', name: 'Q1', type: 'CBR', uuid: EXTRA_UUID }],
			}),
		})
		expect(update.error).toBeUndefined()
		const held = namedIn({ reads: update.after, tagName: 'ConductingEquipment', name: 'Q1' })
		expect(held).toHaveLength(1)
		expect(held[0]).toMatchObject({ templateUuid: EXTRA_UUID, originUuid: '' })
		expect(update.againGroups).toEqual([])
		expect(update.againOffered).toEqual([])
	})
})
