import forkRevision from './fixtures/fork-revision-of-voltage-level-with-an-empty-bay.xml?raw'
import projectVariantOne from './fixtures/project-application-on-voltage-level-selecting-variant-one.xml?raw'
import projectForked from './fixtures/project-forked-voltage-level-with-an-empty-bay.xml?raw'
import projectInstancesInBayAAndBayB from './fixtures/project-instances-in-bay-a-and-bay-b.xml?raw'
import projectGainHeldInBayB from './fixtures/project-two-applications-gaining-a-function-held-in-bay-b.xml?raw'
import projectTwoApplications from './fixtures/project-two-applications-of-one-template-in-bay-a.xml?raw'
import projectVoltageLevelApplication from './fixtures/project-voltage-level-with-an-application-on-it.xml?raw'
import templateGainingFunctionInBayB from './fixtures/template-application-gaining-a-function-in-bay-b.xml?raw'
import templateApplicationRevised from './fixtures/template-application-revised-composing-two-functions.xml?raw'
import templateUnselectedVariant from './fixtures/template-application-with-an-unselected-variant.xml?raw'
import templateFunctionRevised from './fixtures/template-function-revised.xml?raw'
import templateVoltageLevelApplication from './fixtures/template-voltage-level-with-an-application-on-it.xml?raw'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import { apply } from '@/v2019C1/extensions/lifecycle/apply'
import { report } from '@/v2019C1/extensions/lifecycle/report'
import {
	assertExpectedElementQueries,
	assertUnexpectedElementQueries,
	runSclTestCases,
} from '@/v2019C1/test'

import type { Config, Scl } from '@/v2019C1/config'
import type { AppliedInstances } from '@/v2019C1/extensions/lifecycle/apply/apply.types'
import type {
	LifecycleTarget,
	LifecycleVerbTarget,
} from '@/v2019C1/extensions/lifecycle/contract.types'
import type { SclTest } from '@/v2019C1/test'
import type * as Core from '@dialecte/core'

// One case per way a scope can reach beyond the element it names, each as the outcome the design states. Every project is one revision behind
// its template, so each in-scope instance carries a change: the parity check has roots to compare.

/** What a case asks, as the verb's target: the source query is the case's own. */
type Asked = LifecycleVerbTarget extends infer Arm
	? Arm extends LifecycleVerbTarget
		? Omit<Arm, 'sourceQuery'>
		: never
	: never

type TestCase = SclTest.BaseXmlTestCase & {
	targetXml: string
	asked: Asked
	/** The record ids of the Application roots the report lists as changed and the apply reconciles, sorted. */
	applicationRoots: string[]
	/** The record ids of the Function roots the report lists as changed and the apply reconciles, sorted. */
	functionRoots: string[]
	/** The record ids of the references of the template the report tells of as not placed, sorted. */
	referencesNotPlaced: string[]
	/** How many roots the apply places for the first time. */
	placedRoots: number
}

/** An element of the project or the template by its tag and its record id (the `dev:db-id` of the fixture). */
function refOf<Tag extends Scl.ElementsOf>(params: { tagName: Tag; id: string }): Scl.Ref<Tag> {
	const { tagName, id } = params
	return { tagName, id } as Scl.Ref<Tag>
}

const voltageLevel = refOf({ tagName: 'VoltageLevel', id: 'voltage-level' })
const bayA = refOf({ tagName: 'Bay', id: 'bay-a' })
const applicationRef = refOf({ tagName: 'Application', id: 'template-application' })

/** What an entry answered: the report, or the key it refused with. */
async function attemptReport(params: {
	query: Core.Query<Config>
	lifecycle: LifecycleTarget
}): Promise<{ reported?: Awaited<ReturnType<typeof report>>; refusalKey?: string }> {
	const { query, lifecycle } = params
	const caught = await report(query, lifecycle).then(
		(reported) => ({ reported }),
		(error: unknown) => ({ error }),
	)
	return 'reported' in caught
		? { reported: caught.reported }
		: { refusalKey: toDialecteError(caught.error)?.key ?? 'UNKNOWN' }
}

/** The record ids of the roots an apply reconciled, sorted. */
function reconciled(roots: { placement: string; ref: { id: string } }[]): string[] {
	return roots
		.filter((root) => root.placement === 'reconciled')
		.map((root) => root.ref.id)
		.sort()
}

/** The roots an apply reconciled and placed, by the arm of the verb that produced them. */
function appliedRoots(instances: AppliedInstances): {
	applications: string[]
	functions: string[]
	placed: number
} {
	const applications = 'applications' in instances ? instances.applications : []
	const functions = 'functions' in instances ? instances.functions : []
	return {
		applications: reconciled(applications),
		functions: reconciled(functions),
		placed: [...applications, ...functions].filter((root) => root.placement === 'placed').length,
	}
}

describe('scoped template updates, a scope kept to what it names: report, then apply', () => {
	const testCases: SclTest.TestCases<TestCase> = {
		// R1-1: App C owns Prot_C and Ctrl_C, which only claim them: they are no one's `unclaimed`
		'two Applications of one template in Bay A, started from the first → only it and its own Functions updated, the second and its Functions unchanged':
			{
				sourceXml: templateApplicationRevised,
				targetXml: projectTwoApplications,
				asked: {
					verb: 'asd',
					ref: applicationRef,
					anchor: bayA,
					targetInstance: refOf({ tagName: 'Application', id: 'application-a' }),
				},
				applicationRoots: ['application-a'],
				functionRoots: ['ctrl-of-application-a', 'prot-of-application-a'],
				referencesNotPlaced: [],
				placedRoots: 0,
				expectedQueries: [
					'//default:Bay[@name="B1"]/default:Function[@name="Prot"][@desc="revised"]',
					'//default:Bay[@name="B1"]/default:Function[@name="Ctrl"][@desc="revised"]',
				],
				unexpectedQueries: [
					'//default:Function[@name="ProtC"][@desc="revised"]',
					'//default:Function[@name="CtrlC"][@desc="revised"]',
					'//v2019C1:Application[@name="ControlC"][@desc="revised"]',
				],
			},
		// R1-2: the container target decides the search, the anchor only says where a first placement lands
		'instances in Bay A and Bay B, the anchor an empty Bay, started from Bay A → the instance in A updated in place, not refused':
			{
				sourceXml: templateFunctionRevised,
				targetXml: projectInstancesInBayAAndBayB,
				asked: {
					verb: 'fsd',
					ref: refOf({ tagName: 'Function', id: 'template-function' }),
					anchor: refOf({ tagName: 'Bay', id: 'bay-c-empty' }),
					scenario: 'template',
					targetInstance: bayA,
				},
				applicationRoots: [],
				functionRoots: ['function-instance-bay-a'],
				referencesNotPlaced: [],
				placedRoots: 0,
				expectedQueries: ['//default:Bay[@name="B1"]/default:Function[@desc="revised"]'],
				unexpectedQueries: [
					'//default:Bay[@name="B2"]/default:Function[@desc="revised"]',
					'//default:Bay[@name="B3"]/default:Function',
				],
			},
		// R1-3 (Q1): the Application on the VoltageLevel selected V1, so V2's SubFunction Trip is left out of Prot
		'an Application on the VoltageLevel selecting one variant, started from Bay A → the Function in A updated without the SubFunction the other variant adds':
			{
				sourceXml: templateUnselectedVariant,
				targetXml: projectVariantOne,
				asked: { verb: 'asd', ref: applicationRef, anchor: voltageLevel, targetInstance: bayA },
				applicationRoots: [],
				functionRoots: ['prot-in-bay-a'],
				referencesNotPlaced: [],
				placedRoots: 0,
				expectedQueries: [
					'//default:Bay[@name="B1"]/default:Function[@name="Prot"][@desc="revised"]',
				],
				unexpectedQueries: ['//default:Function[@name="Prot"]/default:SubFunction[@name="Trip"]'],
			},
		// R1-4 (Q1 + Q4): the Application on the VoltageLevel already owns Gain in Bay B, outside the scope
		'a gained Function a read-only Application owns in Bay B, started from Bay A → nothing placed outside A, the reference told of, report and apply agree':
			{
				sourceXml: templateGainingFunctionInBayB,
				targetXml: projectGainHeldInBayB,
				asked: { verb: 'asd', ref: applicationRef, anchor: voltageLevel, targetInstance: bayA },
				applicationRoots: ['application-in-bay-a'],
				functionRoots: ['prot-of-application-a', 'prot-of-application-v'],
				referencesNotPlaced: ['gained-function-ref'],
				placedRoots: 0,
				expectedQueries: [
					'//default:Bay[@name="B1"]/default:Function[@name="Prot"][@desc="revised"]',
					'//default:Bay[@name="B2"]/default:Function[@name="Gain"][@desc="before"]',
				],
				unexpectedQueries: ['//default:Bay[@name="B2"]/default:Function[2]'],
			},
		// R1-5: a fork keeps the uuids, so the frame holding the target is found, not placed a second time
		'a fork of a VoltageLevel started from its Bay holding no primary → the existing frame found but not reconciled, no second VoltageLevel placed':
			{
				sourceXml: forkRevision,
				targetXml: projectForked,
				asked: {
					verb: 'ssd',
					ref: refOf({ tagName: 'VoltageLevel', id: 'fork-revision-voltage-level' }),
					anchor: refOf({ tagName: 'Substation', id: 'substation' }),
					scenario: 'fork',
					targetInstance: refOf({ tagName: 'Bay', id: 'bay-a-empty' }),
				},
				applicationRoots: [],
				functionRoots: [],
				referencesNotPlaced: [],
				placedRoots: 0,
				expectedQueries: [
					'//default:Bay[@uuid="b9000000-0000-4000-8000-000000000051"][@desc="before"]',
				],
				unexpectedQueries: [
					'//default:Substation/default:VoltageLevel[2]',
					'//default:Bay[@desc="revised"]',
				],
			},
		// R1-6 (Q1): the Application above the target is read, never written
		'a VoltageLevel template whose Application sits on the VoltageLevel, started from Bay A → not refused, the Function in A updated, the Application and the Function in B unchanged':
			{
				sourceXml: templateVoltageLevelApplication,
				targetXml: projectVoltageLevelApplication,
				asked: {
					verb: 'ssd',
					ref: refOf({ tagName: 'VoltageLevel', id: 'template-voltage-level' }),
					anchor: refOf({ tagName: 'Substation', id: 'substation' }),
					scenario: 'template',
					targetInstance: bayA,
				},
				applicationRoots: [],
				functionRoots: ['prot-in-bay-a'],
				referencesNotPlaced: [],
				placedRoots: 0,
				expectedQueries: [
					'//default:Bay[@name="B1"]/default:Function[@name="Prot"][@desc="revised"]',
				],
				unexpectedQueries: [
					'//v2019C1:Application[@desc="revised"]',
					'//default:Bay[@name="B2"]/default:Function[@desc="revised"]',
				],
			},
	}

	async function act({ testCase, project, source, target }: SclTest.ActParams<TestCase>) {
		if (!target) throw new Error('target required')
		const lifecycle = { ...testCase.asked, sourceQuery: source.query } as LifecycleTarget
		const attempted = await attemptReport({ query: target.query, lifecycle })
		expect(attempted.refusalKey).toBeUndefined()
		const reported = attempted.reported
		if (!reported) throw new Error('report required')

		const reportedRoots = reported.instances.filter(
			(instance) => instance.rootRef && !instance.upToDate,
		)
		function reportedIds(isApplication: boolean): (string | undefined)[] {
			return reportedRoots
				.filter((instance) => isApplication === (instance.rootRef?.tagName === 'Application'))
				.map((instance) => instance.rootRef?.id)
				.sort()
		}
		expect(reportedIds(true)).toEqual(testCase.applicationRoots)
		expect(reportedIds(false)).toEqual(testCase.functionRoots)
		const notPlaced = reported.instances
			.flatMap((instance) => instance.referencesNotPlaced ?? [])
			.map((reference) => reference.reference.id)
			.sort()
		expect(notPlaced).toEqual(testCase.referencesNotPlaced)

		const applied = await target.transaction(async function applyReport(tx) {
			return apply(tx, { ...lifecycle, report: reported, resolution: { decisions: new Map() } })
		})
		const roots = appliedRoots(applied.instances)
		expect(roots.applications).toEqual(testCase.applicationRoots)
		expect(roots.functions).toEqual(testCase.functionRoots)
		expect(roots.placed).toBe(testCase.placedRoots)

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
