import projectAcrossBays from './fixtures/project-application-composing-across-bays.xml?raw'
import projectBeforeTheGain from './fixtures/project-application-composing-in-bay-a-before-the-gain.xml?raw'
import projectOnVoltageLevel from './fixtures/project-application-on-voltage-level.xml?raw'
import projectOnlyInBayB from './fixtures/project-application-only-in-bay-b.xml?raw'
import templateGainingFunctionInBayB from './fixtures/template-application-gaining-a-function-in-bay-b.xml?raw'
import templateRevised from './fixtures/template-application-revised-composing-two-functions.xml?raw'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import { apply } from '@/v2019C1/extensions/lifecycle/apply'
import { report } from '@/v2019C1/extensions/lifecycle/report'
import { asd as updateAsd } from '@/v2019C1/extensions/lifecycle/update/transaction'
import {
	assertExpectedElementQueries,
	assertUnexpectedElementQueries,
	runSclTestCases,
} from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { LifecycleVerbTarget } from '@/v2019C1/extensions/lifecycle/contract.types'
import type { SclTest } from '@/v2019C1/test'

/** What the `asd` target takes as `targetInstance`, read from the contract. */
type TargetInstance = NonNullable<Extract<LifecycleVerbTarget, { verb: 'asd' }>['targetInstance']>

// The template holds the Application Control composing Prot and Ctrl, all revised. Every instance of the project is
// one revision behind, so each in-scope instance carries a change: the parity check has roots to compare.

const applicationRef = {
	tagName: 'Application',
	id: 'template-application',
} as Scl.Ref<'Application'>

/** An element of the project by its tag and its record id (the `dev:db-id` of the fixture). */
function refOf<Tag extends Scl.ElementsOf>(params: { tagName: Tag; id: string }): Scl.Ref<Tag> {
	const { tagName, id } = params
	return { tagName, id } as Scl.Ref<Tag>
}

type TestCase = SclTest.BaseXmlTestCase & {
	targetXml: string
	/** Where the update is started from, as the verb's `anchor`. */
	anchor: Scl.Ref<Scl.ElementsOf>
	/** The one element the consumer started the update from. */
	targetInstance: TargetInstance
	/** The record ids of the Application roots the report lists as changed and the apply reconciles, sorted. */
	applicationRoots: string[]
	/** The record ids of the composed-function roots the report lists as changed and the apply reconciles, sorted. */
	functionRoots: string[]
	/** The record ids of the references of the template the report tells of as not placed, sorted. */
	referencesNotPlaced: string[]
}

describe('update.asd, scoped by targetInstance: report, then apply', () => {
	const testCases: SclTest.TestCases<TestCase> = {
		// I4: the Application and both of its Functions, the one in Bay B included; the Application of Bay C untouched
		'two Applications, started from the Application in Bay A → it and both composed Functions updated, the one in Bay B included, the other Application unchanged':
			{
				sourceXml: templateRevised,
				targetXml: projectAcrossBays,
				anchor: refOf({ tagName: 'Bay', id: 'bay-a' }),
				targetInstance: refOf({ tagName: 'Application', id: 'application-in-bay-a' }),
				applicationRoots: ['application-in-bay-a'],
				functionRoots: ['ctrl-in-bay-b-of-application-a', 'prot-in-bay-a'],
				referencesNotPlaced: [],
				expectedQueries: [
					'//default:Bay[@name="B1"]//v2019C1:Application[@desc="revised"]',
					'//default:Bay[@name="B1"]/default:Function[@name="Prot"][@desc="revised"]',
					'//default:Bay[@name="B2"]/default:Function[@name="Ctrl"][@desc="revised"]',
				],
				unexpectedQueries: [
					'//default:Bay[@name="B3"]//v2019C1:Application[@desc="revised"]',
					'//default:Bay[@name="B3"]/default:Function[@desc="revised"]',
				],
			},
		// I5: the Application of Bay A composes a Function of Bay B, outside the scope
		'an Application composing a Function in Bay A and one in Bay B, started from Bay A → the Application and the Function in A updated, the one in B unchanged':
			{
				sourceXml: templateRevised,
				targetXml: projectAcrossBays,
				anchor: refOf({ tagName: 'VoltageLevel', id: 'voltage-level' }),
				targetInstance: refOf({ tagName: 'Bay', id: 'bay-a' }),
				applicationRoots: ['application-in-bay-a'],
				functionRoots: ['prot-in-bay-a'],
				referencesNotPlaced: [],
				expectedQueries: [
					'//default:Bay[@name="B1"]//v2019C1:Application[@desc="revised"]',
					'//default:Bay[@name="B1"]/default:Function[@name="Prot"][@desc="revised"]',
				],
				unexpectedQueries: [
					'//default:Bay[@name="B2"]/default:Function[@desc="revised"]',
					'//default:Bay[@name="B3"]//v2019C1:Application[@desc="revised"]',
					'//default:Bay[@name="B3"]/default:Function[@desc="revised"]',
				],
			},
		// I6: the Application sits above the target, read for the standings and never written
		'an Application on the VoltageLevel composing Functions in Bay A and Bay B, started from Bay A → the Function in A updated, the Application and the Function in B unchanged':
			{
				sourceXml: templateRevised,
				targetXml: projectOnVoltageLevel,
				anchor: refOf({ tagName: 'VoltageLevel', id: 'voltage-level' }),
				targetInstance: refOf({ tagName: 'Bay', id: 'bay-a' }),
				applicationRoots: [],
				functionRoots: ['prot-in-bay-a'],
				referencesNotPlaced: [],
				expectedQueries: [
					'//default:Bay[@name="B1"]/default:Function[@name="Prot"][@desc="revised"]',
				],
				unexpectedQueries: [
					'//default:VoltageLevel/default:Private//v2019C1:Application[@desc="revised"]',
					'//default:Bay[@name="B2"]/default:Function[@desc="revised"]',
				],
			},
		// I23 (Q4): the template puts the gained Function in Bay B, outside the scope
		'an Application gaining a Function the template puts in Bay B, started from Bay A → neither the Function nor its FunctionRef written, the reference told of':
			{
				sourceXml: templateGainingFunctionInBayB,
				targetXml: projectBeforeTheGain,
				anchor: refOf({ tagName: 'VoltageLevel', id: 'voltage-level' }),
				targetInstance: refOf({ tagName: 'Bay', id: 'bay-a' }),
				applicationRoots: ['application-in-bay-a'],
				functionRoots: ['prot-in-bay-a'],
				referencesNotPlaced: ['gained-function-ref'],
				expectedQueries: [
					'//default:Bay[@name="B1"]//v2019C1:Application[@desc="revised"]',
					'//default:Bay[@name="B1"]/default:Function[@name="Prot"][@desc="revised"]',
				],
				unexpectedQueries: [
					'//default:Function[@name="Gain"]',
					'//v2019C1:FunctionRef[@function="S1/V1/B2/Gain"]',
				],
			},
	}

	async function act({ testCase, project, source, target }: SclTest.ActParams<TestCase>) {
		if (!target) throw new Error('target required')
		const lifecycle = {
			verb: 'asd' as const,
			sourceQuery: source.query,
			ref: applicationRef,
			anchor: testCase.anchor,
			targetInstance: testCase.targetInstance,
		}
		const reported = await report(target.query, lifecycle)
		// parity: the Applications and the composed Functions the report reconciles are the roots the apply reconciles
		const reportedRoots = reported.instances.filter(
			(instance) => instance.rootRef && !instance.upToDate,
		)
		const reportedApplications = reportedRoots
			.filter((instance) => instance.rootRef?.tagName === 'Application')
			.map((instance) => instance.rootRef?.id)
			.sort()
		const reportedFunctions = reportedRoots
			.filter((instance) => instance.rootRef?.tagName !== 'Application')
			.map((instance) => instance.rootRef?.id)
			.sort()
		expect(reportedApplications).toEqual(testCase.applicationRoots)
		expect(reportedFunctions).toEqual(testCase.functionRoots)
		const notPlaced = reported.instances
			.flatMap((instance) => instance.referencesNotPlaced ?? [])
			.map((reference) => reference.reference.id)
			.sort()
		expect(notPlaced).toEqual(testCase.referencesNotPlaced)

		const applied = await target.transaction(async function applyReport(tx) {
			return apply(tx, { ...lifecycle, report: reported, resolution: { decisions: new Map() } })
		})
		const instances = applied.instances.verb === 'asd' ? applied.instances : undefined
		function reconciledIds(roots: { placement: string; ref: { id: string } }[] = []): string[] {
			return roots
				.filter((root) => root.placement === 'reconciled')
				.map((root) => root.ref.id)
				.sort()
		}
		expect(reconciledIds(instances?.applications)).toEqual(testCase.applicationRoots)
		expect(reconciledIds(instances?.functions)).toEqual(testCase.functionRoots)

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
	'//default:Bay[@name="B2"]/default:Function[@name="Prot"][@desc="before"]',
	'//default:Function[@desc="revised"]',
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
		verb: 'asd',
		sourceQuery: source.query,
		ref: applicationRef,
		anchor: testCase.anchor,
		targetInstance: testCase.targetInstance,
	})
}

async function recipeAttempt(params: SclTest.ActParams<RefusalTestCase>): Promise<unknown> {
	const { testCase, source, target } = params
	if (!target) throw new Error('target required')
	return target.transaction(async function updateWithoutReport(tx) {
		await updateAsd(tx, {
			sourceQuery: source.query,
			applicationRef,
			targetParent: testCase.anchor,
			targetInstance: testCase.targetInstance,
		})
	})
}

describe('update.asd, scoped by targetInstance: a target that holds no instance is refused, through report', () => {
	const testCases: SclTest.TestCases<RefusalTestCase> = {
		// Bay A holds no Application of the template: the only one is in Bay B
		'the only Application in Bay B, started from Bay A, through report → refused TARGET_INSTANCE_REQUIRED no-instance, document unchanged':
			{
				sourceXml: templateRevised,
				targetXml: projectOnlyInBayB,
				anchor: refOf({ tagName: 'VoltageLevel', id: 'voltage-level' }),
				targetInstance: refOf({ tagName: 'Bay', id: 'bay-a-without-instance' }),
				reason: 'no-instance',
				unexpectedQueries: UNCHANGED_PROJECT_QUERIES.slice(1),
			},
	}

	runSclTestCases.withExport({ testCases, act: refusalAct(reportAttempt) })
})

describe('update.asd, scoped by targetInstance: a target that holds no instance is refused, through the recipe', () => {
	const testCases: SclTest.TestCases<RefusalTestCase> = {
		// Bay A holds no Application of the template: the only one is in Bay B
		'the only Application in Bay B, started from Bay A, through the recipe with no report → refused TARGET_INSTANCE_REQUIRED no-instance, nothing staged, document unchanged':
			{
				sourceXml: templateRevised,
				targetXml: projectOnlyInBayB,
				anchor: refOf({ tagName: 'VoltageLevel', id: 'voltage-level' }),
				targetInstance: refOf({ tagName: 'Bay', id: 'bay-a-without-instance' }),
				reason: 'no-instance',
				unexpectedQueries: UNCHANGED_PROJECT_QUERIES.slice(1),
			},
	}

	runSclTestCases.withExport({ testCases, act: refusalAct(recipeAttempt) })
})
