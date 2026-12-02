import { findByName, listGroups, reportAndApply } from '../integration-helpers'

import { toDialecteError } from '@dialecte/core'
import { describe, expect, it } from 'vitest'

import { ssd as updateSsd } from '@/v2019C1/extensions/lifecycle/update/transaction'
import {
	ALL_XMLNS_NAMESPACES,
	createSclTestProject,
	CUSTOM_RECORD_ID_ATTRIBUTE,
	openSclDocument,
	runSclTestCases,
} from '@/v2019C1/test'
import { readRevisionTwin } from '@/v2019C1/test/revision-twins'

import type { Scl } from '@/v2019C1/config'
import type { LifecycleTarget } from '@/v2019C1/extensions/lifecycle/contract.types'
import type { SclTest } from '@/v2019C1/test'

const id = CUSTOM_RECORD_ID_ATTRIBUTE
const ns = ALL_XMLNS_NAMESPACES

type ForkTestCase = SclTest.BaseXmlTestCase & {
	targetXml: string
	/** The groups of the first fork's report, `<change> <tag>`, sorted. */
	expectedGroups: string[]
	/** The level of the file the forks name, by its name. Default: its substation. */
	unit?: { tagName: 'VoltageLevel' | 'Bay'; name: string }
	/** Then forked again in turn: each time from the newer revision as this XML gives it, or as the source stands. */
	nextForks: {
		sourceXml?: string
		editSource?: (tx: Scl.Transaction) => Promise<void>
		/** The previous revision, given to this fork as its base. */
		baseXml?: string
		/** The groups of this fork's report, `<change> <tag>`, sorted. */
		expectedGroups?: string[]
	}[]
}

const projectVoltageLevel = {
	tagName: 'VoltageLevel',
	id: 'project-voltage-level',
} as Scl.Ref<'VoltageLevel'>

const projectXml = /* xml */ `
	<SCL ${ns} ${id}="project">
		<Header id="project" uuid="project-file-uuid" ${id}="project-header"/>
		<Substation name="S1" ${id}="project-substation">
			<VoltageLevel name="V1" ${id}="project-voltage-level"/>
		</Substation>
	</SCL>
`

/** The feeder file with a breaker in its bay. */
const feederWithBreakerSsd = /* xml */ `
	<SCL ${ns} ${id}="source">
		<Header id="feeder" uuid="feeder-file-uuid" version="0" revision="1" ${id}="source-header"/>
		<Substation name="TEMPLATE" ${id}="source-substation">
			<VoltageLevel name="TEMPLATE" ${id}="source-voltage-level">
				<Bay name="Feeder" uuid="feeder-uuid" ${id}="source-feeder">
					<ConductingEquipment name="QA1" type="CBR" uuid="breaker-uuid" ${id}="source-breaker"/>
					<Function name="Prot" uuid="prot-uuid" ${id}="source-prot"/>
				</Bay>
			</VoltageLevel>
		</Substation>
	</SCL>
`

async function dropBreaker(tx: Scl.Transaction): Promise<void> {
	await tx.delete({
		tagName: 'ConductingEquipment',
		id: 'source-breaker',
	} as Scl.Ref<'ConductingEquipment'>)
}

const feederSsd = /* xml */ `
	<SCL ${ns} ${id}="source">
		<Header id="feeder" uuid="feeder-file-uuid" version="0" revision="1" ${id}="source-header"/>
		<Substation name="TEMPLATE" ${id}="source-substation">
			<VoltageLevel name="TEMPLATE" ${id}="source-voltage-level">
				<Bay name="Feeder" uuid="feeder-uuid" ${id}="source-feeder">
					<Function name="Prot" uuid="prot-uuid" ${id}="source-prot"/>
				</Bay>
			</VoltageLevel>
		</Substation>
	</SCL>
`

describe('ssd fork: the newer revision of the same file, its uuids kept', () => {
	const testCases: SclTest.TestCases<ForkTestCase> = {
		'a function the newer revision gained keeps its uuid; the forks after add nothing': {
			sourceXml: feederSsd,
			targetXml: projectXml,
			expectedGroups: ['added Bay', 'added Function'],
			nextForks: [
				{
					editSource: async (tx) => {
						await tx.addChild({ tagName: 'Bay', id: 'source-feeder' } as Scl.Ref<'Bay'>, {
							tagName: 'Function',
							attributes: { name: 'Ctrl', uuid: 'ctrl-uuid' },
						})
					},
				},
				{},
			],
			expectedQueries: [
				'//default:Bay[@uuid="feeder-uuid"]/default:Function[@name="Prot"][@uuid="prot-uuid"]',
				'//default:Bay[@uuid="feeder-uuid"]/default:Function[@name="Ctrl"][@uuid="ctrl-uuid"]',
				// the file is listed in the project's Header, once: the forks after the first reconcile
				'//default:Header/default:SourceFiles/default:SclFileReference[@fileUuid="feeder-file-uuid"]',
			],
			unexpectedQueries: [
				'(//default:SclFileReference)[2]',
				'//*[@templateUuid]',
				'//default:Bay[2]',
				'//default:Function[@name="Ctrl"][2]',
				'//default:Function[starts-with(@name, "Ctrl_")]',
			],
		},
		'a bay template of two levels forked into a project level, then its next revision: the gained dataflow once, with its uuids':
			{
				sourceXml: readRevisionTwin({ twin: 'twoLevelBayTemplate', revision: 1 }),
				targetXml: projectXml,
				expectedGroups: [
					'added Application',
					'added Application',
					'added Function',
					'added Function',
					'added VoltageLevel',
				],
				nextForks: [{ sourceXml: readRevisionTwin({ twin: 'twoLevelBayTemplate', revision: 2 }) }],
				unit: { tagName: 'VoltageLevel', name: 'TEMPLATE_HV' },
				expectedQueries: [
					// the second revision links the two levels (an input of one fed by the other): the fork brings the other level
					'//v2019C1:Application[@name="Breaker_App"][@uuid="00000000-0000-4000-8000-000000000442"]',
					// the signal role and the two inputs the second revision gained on the level placed
					'//v2019C1:SignalRole[@uuid="00000000-0000-4000-8000-000000000428"]',
					'//v2019C1:SourceRef[@uuid="00000000-0000-4000-8000-000000000429"]',
					'//v2019C1:SourceRef[@uuid="00000000-0000-4000-8000-000000000430"]',
					// the elements of the first revision, with their uuids
					'//v2019C1:Application[@name="Breaker_App"][@uuid="00000000-0000-4000-8000-000000000412"]',
					'//default:Function[@name="Breaker_Fn"][@uuid="00000000-0000-4000-8000-000000000417"]',
				],
				unexpectedQueries: [
					'(//v2019C1:SignalRole[@uuid="00000000-0000-4000-8000-000000000428"])[2]',
					'(//v2019C1:SourceRef[@uuid="00000000-0000-4000-8000-000000000429"])[2]',
					'(//v2019C1:Application[@uuid="00000000-0000-4000-8000-000000000412"])[2]',
					'(//default:Function[@uuid="00000000-0000-4000-8000-000000000417"])[2]',
				],
			},
		'equipment the previous revision held and the newer one dropped is removed': {
			sourceXml: feederWithBreakerSsd,
			targetXml: projectXml,
			expectedGroups: ['added Bay', 'added Function'],
			nextForks: [
				{
					editSource: dropBreaker,
					baseXml: feederWithBreakerSsd,
					expectedGroups: ['removed ConductingEquipment'],
				},
			],
			expectedQueries: ['//default:Bay[@uuid="feeder-uuid"]/default:Function[@uuid="prot-uuid"]'],
			unexpectedQueries: ['//default:ConductingEquipment'],
		},
		"without the previous revision, equipment the newer one lacks is listed as the project's own and kept":
			{
				sourceXml: feederWithBreakerSsd,
				targetXml: projectXml,
				expectedGroups: ['added Bay', 'added Function'],
				nextForks: [
					{ editSource: dropBreaker, expectedGroups: ['target-only ConductingEquipment'] },
				],
				expectedQueries: [
					'//default:Bay[@uuid="feeder-uuid"]/default:ConductingEquipment[@uuid="breaker-uuid"]',
				],
			},
	}

	async function act({
		testCase,
		project,
		source,
		target,
	}: SclTest.ActParams<ForkTestCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		const lifecycle = await forkTarget({ sourceQuery: source.query, unit: testCase.unit })
		const { report } = await reportAndApply({ document: target, lifecycle })
		expect(listGroups(report)).toEqual(testCase.expectedGroups)

		for (const next of testCase.nextForks) {
			if (next.editSource) await source.transaction(next.editSource)
			const revision = next.sourceXml
				? await openSclDocument({ project, xml: next.sourceXml, label: 'next revision' })
				: source
			const base = next.baseXml
				? await openSclDocument({ project, xml: next.baseXml, label: 'previous revision' })
				: undefined
			const lifecycle = await forkTarget({
				sourceQuery: revision.query,
				baseQuery: base?.query,
				unit: testCase.unit,
			})
			const { report: nextReport } = await reportAndApply({ document: target, lifecycle })
			if (next.expectedGroups) expect(listGroups(nextReport)).toEqual(next.expectedGroups)
		}

		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

/** A fork of the level the case names, or of the file's unit read from its substation. */
async function forkTarget(params: {
	sourceQuery: Scl.Query
	baseQuery?: Scl.Query
	unit?: ForkTestCase['unit']
}): Promise<LifecycleTarget> {
	const { sourceQuery, baseQuery, unit } = params
	const [substation] = await sourceQuery.getRecordsByTagName('Substation')
	const ref = unit
		? await findByName(sourceQuery, unit)
		: { tagName: 'Substation' as const, id: substation.id }
	return {
		verb: 'ssd',
		sourceQuery,
		ref,
		anchor: projectVoltageLevel,
		scenario: 'fork',
		...(baseQuery ? { baseQuery } : {}),
	}
}

describe('ssd fork: the previous revision it is given', () => {
	// the scope is the file's unit, resolved from the file, as the apply resolves it
	function updateParams(params: { sourceQuery: Scl.Query; baseQuery: Scl.Query }) {
		return {
			sourceQuery: params.sourceQuery,
			targetParent: projectVoltageLevel,
			baseQuery: params.baseQuery,
		}
	}

	it('is refused by an update that is not a fork', async () => {
		const { project, source, target } = await createSclTestProject({
			sourceXml: feederSsd,
			targetXml: projectXml,
		})
		if (!target) throw new Error('target required')
		const base = await openSclDocument({ project, xml: feederSsd, label: 'previous revision' })

		const refused = target.document.transaction(async function updateWithBase(tx) {
			await updateSsd(tx, {
				...updateParams({ sourceQuery: source.document.query, baseQuery: base.query }),
				scenario: 'template',
			})
		})
		await expect(refused).rejects.toThrow()
		const refusedWith = await refused.catch((error: unknown) => error)
		const refusal = toDialecteError(refusedWith)
		expect({ key: refusal?.key, meta: refusal?.meta }).toEqual({
			key: 'REVISION_BASE_WITHOUT_FORK',
			meta: { scenario: 'template', verb: 'ssd' },
		})
	})

	it('read by the update alone, without a report: what that revision held and the newer one dropped is removed', async () => {
		const { project, source, target } = await createSclTestProject({
			sourceXml: feederWithBreakerSsd,
			targetXml: projectXml,
		})
		if (!target) throw new Error('target required')
		await reportAndApply({
			document: target.document,
			lifecycle: {
				verb: 'ssd',
				sourceQuery: source.document.query,
				ref: { tagName: 'Substation', id: 'source-substation' },
				anchor: projectVoltageLevel,
				scenario: 'fork',
			},
		})
		const base = await openSclDocument({
			project,
			xml: feederWithBreakerSsd,
			label: 'previous revision',
		})
		await source.document.transaction(dropBreaker)

		await target.document.transaction(async function updateAlone(tx) {
			await updateSsd(tx, {
				...updateParams({ sourceQuery: source.document.query, baseQuery: base.query }),
				scenario: 'fork',
			})
		})

		const xml = (await target.document.query.getSnapshot({ as: 'xml' })) as string
		expect(xml).not.toContain('breaker-uuid')
		expect(xml).toContain('prot-uuid')
	})
})
