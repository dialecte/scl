import forkRevision from './fixtures/fork-revision-of-function.xml?raw'
import projectForkedInBayB from './fixtures/project-function-forked-in-bay-b.xml?raw'
import projectInstanceOnlyInBayB from './fixtures/project-instance-only-in-bay-b.xml?raw'
import projectInstancesInBayAAndBayB from './fixtures/project-instances-in-bay-a-and-bay-b.xml?raw'
import templateRevised from './fixtures/template-function-revised.xml?raw'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import { apply } from '@/v2019C1/extensions/lifecycle/apply'
import { report } from '@/v2019C1/extensions/lifecycle/report'
import { fsd as updateFsd } from '@/v2019C1/extensions/lifecycle/update/transaction'
import {
	assertExpectedElementQueries,
	assertUnexpectedElementQueries,
	runSclTestCases,
} from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type {
	LifecycleScenario,
	LifecycleVerbTarget,
} from '@/v2019C1/extensions/lifecycle/contract.types'
import type { SclTest } from '@/v2019C1/test'

/** What the `fsd` target takes as `targetInstance`, read from the contract. */
type TargetInstance = NonNullable<Extract<LifecycleVerbTarget, { verb: 'fsd' }>['targetInstance']>

// The template holds the function Prot (with a subfunction Trip), both revised. Every instance of the project is
// one revision behind, so each in-scope instance carries a change: the parity check has roots to compare.

const functionRef = { tagName: 'Function', id: 'template-function' } as Scl.Ref<'Function'>

/** An element of the project by its tag and its record id (the `dev:db-id` of the fixture). */
function refOf<Tag extends Scl.ElementsOf>(tagName: Tag, id: string): Scl.Ref<Tag> {
	return { tagName, id } as Scl.Ref<Tag>
}

type TestCase = SclTest.BaseXmlTestCase & {
	targetXml: string
	scenario: Exclude<LifecycleScenario, 'copy'>
	/** The function of the template (or of the newer revision) the update reconciles from. */
	ref: Scl.Ref<'Function'>
	/** Where the update is started from, as the verb's `anchor`. */
	anchor: Scl.Ref<Scl.ElementsOf>
	/** The one element the consumer started the update from. */
	targetInstance: TargetInstance
	/** The record ids of the instance roots the report lists as changed and the apply reconciles, sorted. */
	reconciledRoots: string[]
}

describe('update.fsd, scoped by targetInstance: report, then apply', () => {
	const testCases: SclTest.TestCases<TestCase> = {
		'instances in Bay A and Bay B, started from Bay A → the instance in A updated, the one in B unchanged':
			{
				sourceXml: templateRevised,
				targetXml: projectInstancesInBayAAndBayB,
				scenario: 'template',
				ref: functionRef,
				anchor: refOf('VoltageLevel', 'voltage-level'),
				targetInstance: refOf('Bay', 'bay-a'),
				reconciledRoots: ['function-instance-bay-a'],
				expectedQueries: ['//default:Bay[@name="B1"]/default:Function[@desc="revised"]'],
				unexpectedQueries: ['//default:Bay[@name="B2"]/default:Function[@desc="revised"]'],
			},
		'instances in Bay A and Bay B, started from the subfunction of the one in A → the function holding it updated, the one in B unchanged':
			{
				sourceXml: templateRevised,
				targetXml: projectInstancesInBayAAndBayB,
				scenario: 'template',
				ref: functionRef,
				anchor: refOf('VoltageLevel', 'voltage-level'),
				targetInstance: refOf('SubFunction', 'subfunction-in-function-bay-a'),
				reconciledRoots: ['function-instance-bay-a'],
				expectedQueries: ['//default:Bay[@name="B1"]/default:Function[@desc="revised"]'],
				unexpectedQueries: ['//default:Bay[@name="B2"]/default:Function[@desc="revised"]'],
			},
		'instances in Bay A and Bay B, started from the function in A → that function updated, the one in B unchanged':
			{
				sourceXml: templateRevised,
				targetXml: projectInstancesInBayAAndBayB,
				scenario: 'template',
				ref: functionRef,
				anchor: refOf('VoltageLevel', 'voltage-level'),
				targetInstance: refOf('Function', 'function-instance-bay-a'),
				reconciledRoots: ['function-instance-bay-a'],
				expectedQueries: ['//default:Bay[@name="B1"]/default:Function[@desc="revised"]'],
				unexpectedQueries: ['//default:Bay[@name="B2"]/default:Function[@desc="revised"]'],
			},
		// the anchor is the empty Bay B3: it does not decide, the climb from the subfunction finds the instance in B2
		'anchor an empty Bay, started from the subfunction of an instance in another Bay → that instance updated where it sits, nothing placed under the anchor':
			{
				sourceXml: templateRevised,
				targetXml: projectInstancesInBayAAndBayB,
				scenario: 'template',
				ref: functionRef,
				anchor: refOf('Bay', 'bay-c-empty'),
				targetInstance: refOf('SubFunction', 'subfunction-in-function-bay-b'),
				reconciledRoots: ['function-instance-bay-b'],
				expectedQueries: ['//default:Bay[@name="B2"]/default:Function[@desc="revised"]'],
				unexpectedQueries: [
					'//default:Bay[@name="B1"]/default:Function[@desc="revised"]',
					'//default:Bay[@name="B3"]/default:Function',
				],
			},
		'an instantiate started from Bay A while Bay B holds an instance → a new instance placed in A, none updated, no refusal':
			{
				sourceXml: templateRevised,
				targetXml: projectInstanceOnlyInBayB,
				ref: functionRef,
				scenario: 'instantiate',
				anchor: refOf('Bay', 'bay-a-without-instance'),
				targetInstance: refOf('Bay', 'bay-a-without-instance'),
				reconciledRoots: [],
				expectedQueries: [
					'//default:Bay[@name="B1"]/default:Function[@name="Prot"][@desc="revised"]',
				],
				unexpectedQueries: ['//default:Bay[@name="B2"]/default:Function[@desc="revised"]'],
			},
		'a fork started from Bay A while the own-uuid function sits in Bay B → reconciled where it sits':
			{
				sourceXml: forkRevision,
				targetXml: projectForkedInBayB,
				scenario: 'fork',
				ref: { tagName: 'Function', id: 'fork-revision-function' },
				anchor: refOf('VoltageLevel', 'voltage-level'),
				targetInstance: refOf('Bay', 'bay-a-without-instance'),
				reconciledRoots: ['function-forked-bay-b'],
				expectedQueries: ['//default:Bay[@name="B2"]/default:Function[@desc="revised"]'],
				unexpectedQueries: ['//default:Bay[@name="B1"]/default:Function'],
			},
	}

	async function act({ testCase, project, source, target }: SclTest.ActParams<TestCase>) {
		if (!target) throw new Error('target required')
		const lifecycle = {
			verb: 'fsd' as const,
			sourceQuery: source.query,
			ref: testCase.ref,
			anchor: testCase.anchor,
			scenario: testCase.scenario,
			targetInstance: testCase.targetInstance,
		}
		const reported = await report(target.query, lifecycle)
		// parity: the instances the report reconciles are the roots the apply reconciles
		const reportedRoots = reported.instances
			.filter((instance) => instance.rootRef && !instance.upToDate)
			.map((instance) => instance.rootRef?.id)
			.sort()
		expect(reportedRoots).toEqual(testCase.reconciledRoots)

		const applied = await target.transaction(async function applyReport(tx) {
			return apply(tx, { ...lifecycle, report: reported, resolution: { decisions: new Map() } })
		})

		const appliedRoots = (applied.instances.verb === 'fsd' ? applied.instances.functions : [])
			.filter((root) => root.placement === 'reconciled')
			.map((root) => root.ref.id)
			.sort()
		expect(appliedRoots).toEqual(testCase.reconciledRoots)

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
	'//default:Bay[@name="B1"]/default:Function[@name="Prot"]',
	'//default:Function[@desc="revised"]',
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
		verb: 'fsd',
		sourceQuery: source.query,
		ref: functionRef,
		anchor: testCase.anchor,
		targetInstance: testCase.targetInstance,
	})
}

async function recipeAttempt(params: SclTest.ActParams<RefusalTestCase>): Promise<unknown> {
	const { testCase, source, target } = params
	if (!target) throw new Error('target required')
	return target.transaction(async function updateWithoutReport(tx) {
		await updateFsd(tx, {
			sourceQuery: source.query,
			functionRef,
			targetParent: testCase.anchor,
			targetInstance: testCase.targetInstance,
		})
	})
}

describe('update.fsd, scoped by targetInstance: a target that holds no instance is refused, through report', () => {
	const testCases: SclTest.TestCases<RefusalTestCase> = {
		'the only instance in Bay B, started from Bay A, through report → refused TARGET_INSTANCE_REQUIRED no-instance, document unchanged':
			{
				sourceXml: templateRevised,
				targetXml: projectInstanceOnlyInBayB,
				anchor: refOf('VoltageLevel', 'voltage-level'),
				targetInstance: refOf('Bay', 'bay-a-without-instance'),
				reason: 'no-instance',
				unexpectedQueries: UNCHANGED_PROJECT_QUERIES,
			},
		'started from a function that is no instance, through report → refused TARGET_INSTANCE_REQUIRED not-an-instance, document unchanged':
			{
				sourceXml: templateRevised,
				targetXml: projectInstanceOnlyInBayB,
				anchor: refOf('VoltageLevel', 'voltage-level'),
				targetInstance: refOf('Function', 'function-without-lineage-bay-a'),
				reason: 'not-an-instance',
				unexpectedQueries: UNCHANGED_PROJECT_QUERIES,
			},
	}

	runSclTestCases.withExport({ testCases, act: refusalAct(reportAttempt) })
})

describe('update.fsd, scoped by targetInstance: a target that holds no instance is refused, through the recipe', () => {
	const testCases: SclTest.TestCases<RefusalTestCase> = {
		'the only instance in Bay B, started from Bay A, through the recipe with no report → refused TARGET_INSTANCE_REQUIRED no-instance, nothing staged, document unchanged':
			{
				sourceXml: templateRevised,
				targetXml: projectInstanceOnlyInBayB,
				anchor: refOf('VoltageLevel', 'voltage-level'),
				targetInstance: refOf('Bay', 'bay-a-without-instance'),
				reason: 'no-instance',
				unexpectedQueries: UNCHANGED_PROJECT_QUERIES,
			},
	}

	runSclTestCases.withExport({ testCases, act: refusalAct(recipeAttempt) })
})
