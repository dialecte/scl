import projectInstanceOnlyInBayB from './fixtures/project-bay-instance-only-in-bay-b.xml?raw'
import projectCtrlHeldOnlyInBayB from './fixtures/project-bay-instances-ctrl-held-only-in-bay-b.xml?raw'
import projectInstancesInBayAAndBayB from './fixtures/project-bay-instances-in-bay-a-and-bay-b.xml?raw'
import projectBaysWithoutInstance from './fixtures/project-bays-without-instance.xml?raw'
import projectVoltageLevelInstance from './fixtures/project-voltage-level-instance-with-two-bays.xml?raw'
import templateGainingFunction from './fixtures/template-bay-revised-gaining-a-function.xml?raw'
import templateGainingApplication from './fixtures/template-bay-revised-gaining-an-application.xml?raw'
import templateHoldingTwoFunctions from './fixtures/template-bay-revised-holding-a-function-and-a-second.xml?raw'
import templateHoldingFunction from './fixtures/template-bay-revised-holding-a-function.xml?raw'
import templateVoltageLevelGainingFunction from './fixtures/template-voltage-level-revised-gaining-a-function.xml?raw'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import { apply } from '@/v2019C1/extensions/lifecycle/apply'
import { report } from '@/v2019C1/extensions/lifecycle/report'
import { ssd as updateSsd } from '@/v2019C1/extensions/lifecycle/update/transaction'
import {
	assertExpectedElementQueries,
	assertUnexpectedElementQueries,
	runSclTestCases,
} from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { TopologyStructuralTag } from '@/v2019C1/constants'
import type {
	LifecycleScenario,
	LifecycleVerbTarget,
} from '@/v2019C1/extensions/lifecycle/contract.types'
import type { SclTest } from '@/v2019C1/test'

/** What the `ssd` target takes as `targetInstance`, read from the contract. */
type TargetInstance = NonNullable<Extract<LifecycleVerbTarget, { verb: 'ssd' }>['targetInstance']>

// Every template of these cases is one revision ahead of its instances (the frame's description, each held function's),
// so each in-scope instance carries a change: the parity check has roots to compare. The frames are asserted from the
// XML; the applications and the functions are the roots the report names and the apply returns.

const bayRef = { tagName: 'Bay', id: 'template-bay' } as Scl.Ref<TopologyStructuralTag>
const voltageLevelRef = {
	tagName: 'VoltageLevel',
	id: 'template-voltage-level',
} as Scl.Ref<TopologyStructuralTag>

/** An element of the project by its tag and its record id (the `dev:db-id` of the fixture). */
function refOf<Tag extends Scl.ElementsOf>(params: { tagName: Tag; id: string }): Scl.Ref<Tag> {
	const { tagName, id } = params
	return { tagName, id } as Scl.Ref<Tag>
}

const voltageLevel = refOf({ tagName: 'VoltageLevel', id: 'voltage-level' })

type TestCase = SclTest.BaseXmlTestCase & {
	targetXml: string
	scenario: LifecycleScenario
	/** The level of the template the update reconciles from, as the verb's `ref`. */
	ref: Scl.Ref<TopologyStructuralTag>
	/** Where the update is started from, as the verb's `anchor`. */
	anchor: Scl.Ref<Scl.ElementsOf>
	/** The one element the consumer started the update from. */
	targetInstance: TargetInstance
	/** The record ids of the Application roots the report lists as changed and the apply reconciles, sorted. */
	applicationRoots: string[]
	/** The record ids of the Function roots the report lists as changed and the apply reconciles, sorted. */
	functionRoots: string[]
	/** How many applications and functions the report places for the first time, and the apply with it. */
	placedPrimaries: number
}

describe('update.ssd, scoped by targetInstance: report, then apply', () => {
	const testCases: SclTest.TestCases<TestCase> = {
		// I7: the frame of Bay A and its function updated, Bay B untouched
		'a Bay template placed in Bay A and Bay B, started from Bay A → the frame and the function of A updated, B unchanged':
			{
				sourceXml: templateHoldingFunction,
				targetXml: projectInstancesInBayAAndBayB,
				scenario: 'template',
				ref: bayRef,
				anchor: voltageLevel,
				targetInstance: refOf({ tagName: 'Bay', id: 'bay-a' }),
				applicationRoots: [],
				functionRoots: ['prot-in-bay-a'],
				placedPrimaries: 0,
				expectedQueries: [
					'//default:Bay[@name="B1"][@desc="revised"]/default:Function[@name="Prot"][@desc="revised"]',
				],
				unexpectedQueries: [
					'//default:Bay[@name="B2"][@desc="revised"]',
					'//default:Bay[@name="B2"]/default:Function[@desc="revised"]',
				],
			},
		// I8, Q2: the target lies below the frame root, the frame above it is out of scope (C1)
		'a VoltageLevel template, started from one Bay of its instance → the frame not reconciled, the function under the Bay updated, the gained function placed nowhere':
			{
				sourceXml: templateVoltageLevelGainingFunction,
				targetXml: projectVoltageLevelInstance,
				scenario: 'template',
				ref: voltageLevelRef,
				anchor: refOf({ tagName: 'Substation', id: 'substation' }),
				targetInstance: refOf({ tagName: 'Bay', id: 'bay-a' }),
				applicationRoots: [],
				functionRoots: ['prot-in-bay-a'],
				placedPrimaries: 0,
				expectedQueries: [
					'//default:Bay[@name="B1"]/default:Function[@name="Prot"][@desc="revised"]',
				],
				unexpectedQueries: [
					'//default:VoltageLevel[@desc="revised"]',
					'//default:Bay[@desc="revised"]',
					'//default:Bay[@name="B2"]/default:Function[@desc="revised"]',
					'//default:Function[@name="Gain"]',
				],
			},
		// I9
		'a template gaining a Function, started from Bay A → the Function placed in A only': {
			sourceXml: templateGainingFunction,
			targetXml: projectInstancesInBayAAndBayB,
			scenario: 'template',
			ref: bayRef,
			anchor: voltageLevel,
			targetInstance: refOf({ tagName: 'Bay', id: 'bay-a' }),
			applicationRoots: [],
			functionRoots: ['prot-in-bay-a'],
			placedPrimaries: 1,
			expectedQueries: [
				'//default:Bay[@name="B1"][@desc="revised"]/default:Function[@name="Gain"][@templateUuid="f0000000-0000-4000-8000-000000000003"]',
			],
			unexpectedQueries: ['//default:Bay[@name="B2"]/default:Function[@name="Gain"]'],
		},
		// I10
		'a template gaining an Application composing a new Function, started from Bay A → both placed in A only':
			{
				sourceXml: templateGainingApplication,
				targetXml: projectInstancesInBayAAndBayB,
				scenario: 'template',
				ref: bayRef,
				anchor: voltageLevel,
				targetInstance: refOf({ tagName: 'Bay', id: 'bay-a' }),
				applicationRoots: [],
				functionRoots: ['prot-in-bay-a'],
				placedPrimaries: 2,
				expectedQueries: [
					'//default:Bay[@name="B1"]//v2019C1:Application[@name="Control"]',
					'//default:Bay[@name="B1"]/default:Function[@name="Ctrl"]',
				],
				unexpectedQueries: [
					'//default:Bay[@name="B2"]//v2019C1:Application',
					'//default:Bay[@name="B2"]/default:Function[@name="Ctrl"]',
				],
			},
		// I11, Q5: Ctrl is held in Bay B only, so it is gained as seen from Bay A
		'a Function held only in Bay B and missing from Bay A, started from Bay A → placed fresh in A, the one in B unchanged':
			{
				sourceXml: templateHoldingTwoFunctions,
				targetXml: projectCtrlHeldOnlyInBayB,
				scenario: 'template',
				ref: bayRef,
				anchor: voltageLevel,
				targetInstance: refOf({ tagName: 'Bay', id: 'bay-a' }),
				applicationRoots: [],
				functionRoots: ['prot-in-bay-a'],
				placedPrimaries: 1,
				expectedQueries: [
					'//default:Bay[@name="B1"]/default:Function[@name="Prot"][@desc="revised"]',
					'//default:Bay[@name="B1"]/default:Function[@name="Ctrl"][@templateUuid="f0000000-0000-4000-8000-000000000002"]',
				],
				unexpectedQueries: [
					'//default:Bay[@name="B2"]/default:Function[@name="Ctrl"][@desc="revised"]',
					'//default:Bay[@name="B2"][@desc="revised"]',
					'//default:Bay[@name="B2"]/default:Function[@name="Prot"]',
				],
			},
		// I21, C2: a fork places as today; only the template scenario refuses
		'a fork started from Bay A while the project holds no instance → placed fresh, nothing refused':
			{
				sourceXml: templateHoldingFunction,
				targetXml: projectBaysWithoutInstance,
				scenario: 'fork',
				ref: bayRef,
				anchor: voltageLevel,
				targetInstance: refOf({ tagName: 'Bay', id: 'bay-a-without-instance' }),
				applicationRoots: [],
				functionRoots: [],
				placedPrimaries: 1,
				expectedQueries: [
					'//default:Bay[@uuid="b0000000-0000-4000-8000-000000000001"]/default:Function[@name="Prot"]',
				],
			},
	}

	async function act({ testCase, project, source, target }: SclTest.ActParams<TestCase>) {
		if (!target) throw new Error('target required')
		const lifecycle = {
			verb: 'ssd' as const,
			sourceQuery: source.query,
			ref: testCase.ref,
			anchor: testCase.anchor,
			scenario: testCase.scenario,
			targetInstance: testCase.targetInstance,
		}
		const reported = await report(target.query, lifecycle)
		const reportedRoots = reported.instances.filter(
			(instance) => instance.rootRef && !instance.upToDate,
		)
		function reportedIds(isApplication: boolean): (string | undefined)[] {
			return reportedRoots
				.filter((instance) => isApplication === (instance.rootRef?.tagName === 'Application'))
				.filter((instance) => ['Application', 'Function'].includes(instance.rootRef?.tagName ?? ''))
				.map((instance) => instance.rootRef?.id)
				.sort()
		}
		expect(reportedIds(true)).toEqual(testCase.applicationRoots)
		expect(reportedIds(false)).toEqual(testCase.functionRoots)
		const reportedPlaced = reported.instances.filter(
			(instance) =>
				!instance.rootRef && ['Application', 'Function'].includes(instance.tree.tagName),
		).length

		const applied = await target.transaction(async function applyReport(tx) {
			return apply(tx, { ...lifecycle, report: reported, resolution: { decisions: new Map() } })
		})
		const instances = applied.instances.verb === 'ssd' ? applied.instances : undefined
		function appliedIds(roots: { placement: string; ref: { id: string } }[] = []): string[] {
			return roots
				.filter((root) => root.placement === 'reconciled')
				.map((root) => root.ref.id)
				.sort()
		}
		expect(appliedIds(instances?.applications)).toEqual(testCase.applicationRoots)
		expect(appliedIds(instances?.functions)).toEqual(testCase.functionRoots)
		const appliedPlaced = [
			...(instances?.applications ?? []),
			...(instances?.functions ?? []),
		].filter((root) => root.placement === 'placed').length
		expect({ reportedPlaced, appliedPlaced }).toEqual({
			reportedPlaced: testCase.placedPrimaries,
			appliedPlaced: testCase.placedPrimaries,
		})

		const { file } = await project.export({
			documentId: target.documentId,
			indent: false,
			withDatabaseIds: true,
		})
		const xml = await file.text()
		const { expectedQueries = [], unexpectedQueries = [] } = testCase
		expect(() => assertExpectedElementQueries({ xml, queries: expectedQueries })).not.toThrow()
		expect(() => assertUnexpectedElementQueries({ xml, queries: unexpectedQueries })).not.toThrow()
		return { assertOn: 'target' as const }
	}

	runSclTestCases.withExport({ testCases, act })
})

type RefusalTestCase = SclTest.BaseXmlTestCase & {
	targetXml: string
	anchor: Scl.Ref<Scl.ElementsOf>
	targetInstance: TargetInstance
	reason: 'no-instance' | 'not-an-instance'
}

/** Nothing placed, nothing revised: the document as the case gave it. */
const UNCHANGED_PROJECT_QUERIES = [
	'//default:Function[@desc="revised"]',
	'//default:Bay[@desc="revised"]',
	'//default:Bay[@name="B1"]/default:Function',
]

/** What an entry is asked, given the case: its answer, refused or not. */
type Attempt = (params: SclTest.ActParams<RefusalTestCase>) => Promise<unknown>

/** The act of a refusal table: the attempt refused with TARGET_INSTANCE_REQUIRED and its reason, the document as it was. */
function refusalAct(attempt: Attempt) {
	return async function act(params: SclTest.ActParams<RefusalTestCase>) {
		const { testCase, project, target } = params
		if (!target) throw new Error('target required')
		async function exported(): Promise<string> {
			const { file } = await project.export({ documentId: target?.documentId ?? '', indent: false })
			return file.text()
		}
		const before = await exported()
		const caught = await attempt(params).then(
			() => undefined,
			(error: unknown) => error,
		)
		const refusal = toDialecteError(caught)
		expect({ key: refusal?.key, meta: refusal?.meta }).toEqual({
			key: 'TARGET_INSTANCE_REQUIRED',
			meta: expect.objectContaining({ reason: testCase.reason }),
		})
		const after = await exported()
		expect(after).toBe(before)
		return { assertOn: 'target' as const }
	}
}

async function reportAttempt(params: SclTest.ActParams<RefusalTestCase>): Promise<unknown> {
	const { testCase, source, target } = params
	if (!target) throw new Error('target required')
	return report(target.query, {
		verb: 'ssd',
		sourceQuery: source.query,
		ref: bayRef,
		anchor: testCase.anchor,
		targetInstance: testCase.targetInstance,
	})
}

async function recipeAttempt(params: SclTest.ActParams<RefusalTestCase>): Promise<unknown> {
	const { testCase, source, target } = params
	if (!target) throw new Error('target required')
	return target.transaction(async function updateWithoutReport(tx) {
		await updateSsd(tx, {
			sourceQuery: source.query,
			scopeRef: bayRef,
			targetParent: testCase.anchor,
			targetInstance: testCase.targetInstance,
		})
	})
}

describe('update.ssd, scoped by targetInstance: a target that holds no instance is refused, through report', () => {
	const testCases: SclTest.TestCases<RefusalTestCase> = {
		// I14: Bay A holds no instance of the Bay template: the only one is in Bay B
		'the only instance in Bay B, started from Bay A, through report → refused TARGET_INSTANCE_REQUIRED no-instance, document unchanged':
			{
				sourceXml: templateHoldingFunction,
				targetXml: projectInstanceOnlyInBayB,
				anchor: voltageLevel,
				targetInstance: refOf({ tagName: 'Bay', id: 'bay-a-without-instance' }),
				reason: 'no-instance',
				unexpectedQueries: UNCHANGED_PROJECT_QUERIES,
			},
	}

	runSclTestCases.withExport({ testCases, act: refusalAct(reportAttempt) })
})

describe('update.ssd, scoped by targetInstance: a target that holds no instance is refused, through the recipe', () => {
	const testCases: SclTest.TestCases<RefusalTestCase> = {
		// I17
		'the only instance in Bay B, started from Bay A, through the recipe with no report → refused TARGET_INSTANCE_REQUIRED no-instance, nothing staged, document unchanged':
			{
				sourceXml: templateHoldingFunction,
				targetXml: projectInstanceOnlyInBayB,
				anchor: voltageLevel,
				targetInstance: refOf({ tagName: 'Bay', id: 'bay-a-without-instance' }),
				reason: 'no-instance',
				unexpectedQueries: UNCHANGED_PROJECT_QUERIES,
			},
	}

	runSclTestCases.withExport({ testCases, act: refusalAct(recipeAttempt) })
})
