import forkRevision from './fixtures/fork-revision-of-function.xml?raw'
import projectForkedAsSubFunction from './fixtures/project-function-forked-as-a-subfunction.xml?raw'
import projectSubstationInstance from './fixtures/project-substation-instance-with-an-empty-voltage-level.xml?raw'
import projectVoltageLevelWithBareBay from './fixtures/project-voltage-level-instance-with-a-bare-bay.xml?raw'
import templateSubstation from './fixtures/template-substation-holding-a-protected-bay.xml?raw'
import templateVoltageLevel from './fixtures/template-voltage-level-holding-a-protected-bay-and-a-bare-bay.xml?raw'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import { apply } from '@/v2019C1/extensions/lifecycle/apply'
import { report } from '@/v2019C1/extensions/lifecycle/report'
import {
	assertExpectedElementQueries,
	assertUnexpectedElementQueries,
	runSclTestCases,
} from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type {
	LifecycleTarget,
	LifecycleVerbTarget,
} from '@/v2019C1/extensions/lifecycle/contract.types'
import type { SclTest } from '@/v2019C1/test'

// Round 2 of the review: a scope root is not always a Bay. Each case is the outcome the design states, and a thrown error is
// caught and asserted on, so a crash fails an assertion.

/** What a case asks, as the verb's target: the source query is the case's own. */
type Asked = LifecycleVerbTarget extends infer Arm
	? Arm extends LifecycleVerbTarget
		? Omit<Arm, 'sourceQuery'>
		: never
	: never

type BaseCase = SclTest.BaseXmlTestCase & {
	targetXml: string
	asked: Asked
}

type ReconciledCase = BaseCase & {
	/** The record ids of the Function roots the apply reconciles, sorted. */
	functionRoots: string[]
}

type RefusedCase = BaseCase & {
	/** The reason TARGET_INSTANCE_REQUIRED carries. */
	reason: string
}

/** An element of the project or the template by its tag and its record id (the `dev:db-id` of the fixture). */
function refOf<Tag extends Scl.ElementsOf>(params: { tagName: Tag; id: string }): Scl.Ref<Tag> {
	const { tagName, id } = params
	return { tagName, id } as Scl.Ref<Tag>
}

/** The key and the reason an error carries, or a marker when it is not a Dialecte error. */
function describeError(error: unknown): { key: string; reason?: unknown } {
	const refusal = toDialecteError(error)
	if (!refusal) return { key: `NOT A DIALECTE ERROR: ${String(error)}` }
	const meta = refusal.meta as { reason?: unknown } | undefined
	return { key: refusal.key, reason: meta?.reason }
}

async function exported(params: SclTest.ActParams<BaseCase>): Promise<string> {
	const { project, target } = params
	if (!target) throw new Error('target required')
	const { file } = await project.export({
		documentId: target.documentId,
		indent: false,
		withDatabaseIds: true,
	})
	return file.text()
}

/** The report, then the apply: what they answered, or the error either threw. */
async function attemptUpdate(params: SclTest.ActParams<BaseCase>) {
	const { testCase, source, target } = params
	if (!target) throw new Error('target required')
	const lifecycle = { ...testCase.asked, sourceQuery: source.query } as LifecycleTarget
	async function reportThenApply() {
		const reported = await report(target?.query as never, lifecycle)
		return (target as NonNullable<typeof target>).transaction(async function applyReport(tx) {
			return apply(tx, { ...lifecycle, report: reported, resolution: { decisions: new Map() } })
		})
	}
	return reportThenApply().then(
		(applied) => ({ applied }),
		(error: unknown) => ({ error }),
	)
}

describe('scoped template updates, a scope root that is not a Bay: reconciled where it sits', () => {
	const testCases: SclTest.TestCases<ReconciledCase> = {
		// R2-1a: the Substation frame is out of scope; its VoltageLevel is the target and holds the primary
		'a Substation template update started from a VoltageLevel holding a primary → the primary reconciled, no error':
			{
				sourceXml: templateSubstation,
				targetXml: projectSubstationInstance,
				asked: {
					verb: 'ssd',
					ref: refOf({ tagName: 'Substation', id: 'template-substation' }),
					anchor: refOf({ tagName: 'SCL', id: 'project' }),
					scenario: 'template',
					targetInstance: refOf({ tagName: 'VoltageLevel', id: 'voltage-level-with-a-primary' }),
				},
				functionRoots: ['prot-in-bay-a'],
				expectedQueries: [
					'//default:Bay[@name="B1"]/default:Function[@name="Prot"][@desc="revised"]',
				],
			},
		// R2-1c: the element the fork keeps the uuid of is a SubFunction, found where it sits
		'a fork whose own-uuid element is a SubFunction, started from it → reconciled where it sits, no error':
			{
				sourceXml: forkRevision,
				targetXml: projectForkedAsSubFunction,
				asked: {
					verb: 'fsd',
					ref: refOf({ tagName: 'Function', id: 'fork-revision-function' }),
					anchor: refOf({ tagName: 'Bay', id: 'bay-a' }),
					scenario: 'fork',
					targetInstance: refOf({ tagName: 'SubFunction', id: 'subfunction-forked' }),
				},
				functionRoots: ['subfunction-forked'],
				expectedQueries: [
					'//default:Function[@name="Outer"]/default:SubFunction[@name="Prot"][@desc="revised"]',
				],
			},
	}

	async function act(params: SclTest.ActParams<ReconciledCase>) {
		const { testCase } = params
		const attempted = await attemptUpdate(params)
		const failure = 'error' in attempted ? describeError(attempted.error) : 'no error'
		expect(failure).toBe('no error')
		const instances = 'applied' in attempted ? attempted.applied.instances : undefined
		const functions = instances && 'functions' in instances ? instances.functions : []
		expect(
			functions
				.filter((root) => root.placement === 'reconciled')
				.map((root) => root.ref.id)
				.sort(),
		).toEqual(testCase.functionRoots)

		const xml = await exported(params)
		const { expectedQueries = [], unexpectedQueries = [] } = testCase
		expect(() => assertExpectedElementQueries({ xml, queries: expectedQueries })).not.toThrow()
		expect(() => assertUnexpectedElementQueries({ xml, queries: unexpectedQueries })).not.toThrow()
		return { assertOn: 'target' as const }
	}

	runSclTestCases.withExport({ testCases, act })
})

describe('scoped template updates, a scope root that is not a Bay: a target holding no instance is refused', () => {
	const testCases: SclTest.TestCases<RefusedCase> = {
		// R2-1b: the target is a VoltageLevel, so the refusal reads it as one
		'a Substation template update started from an empty VoltageLevel → refused TARGET_INSTANCE_REQUIRED no-instance, document unchanged':
			{
				sourceXml: templateSubstation,
				targetXml: projectSubstationInstance,
				asked: {
					verb: 'ssd',
					ref: refOf({ tagName: 'Substation', id: 'template-substation' }),
					anchor: refOf({ tagName: 'SCL', id: 'project' }),
					scenario: 'template',
					targetInstance: refOf({ tagName: 'VoltageLevel', id: 'voltage-level-without-instance' }),
				},
				reason: 'no-instance',
				unexpectedQueries: [
					'//default:Function[@desc="revised"]',
					'//default:Substation[@desc="revised"]',
				],
			},
		// R2-2: the frame is evidence for a fork only; a template update from a Bay holding no primary is refused
		'a VoltageLevel template update started from an empty Bay inside the frame instance → refused TARGET_INSTANCE_REQUIRED no-instance, document unchanged':
			{
				sourceXml: templateVoltageLevel,
				targetXml: projectVoltageLevelWithBareBay,
				asked: {
					verb: 'ssd',
					ref: refOf({ tagName: 'VoltageLevel', id: 'template-voltage-level' }),
					anchor: refOf({ tagName: 'Substation', id: 'substation' }),
					scenario: 'template',
					targetInstance: refOf({ tagName: 'Bay', id: 'bay-c-without-primary' }),
				},
				reason: 'no-instance',
				unexpectedQueries: [
					'//default:Function[@desc="revised"]',
					'//default:VoltageLevel[@desc="revised"]',
				],
			},
	}

	async function act(params: SclTest.ActParams<RefusedCase>) {
		const { testCase } = params
		const before = await exported(params)
		const attempted = await attemptUpdate(params)
		const answer = 'error' in attempted ? describeError(attempted.error) : { key: 'NOT REFUSED' }
		expect(answer).toEqual({ key: 'TARGET_INSTANCE_REQUIRED', reason: testCase.reason })
		const after = await exported(params)
		expect(after).toBe(before)
		const { unexpectedQueries = [] } = testCase
		expect(() =>
			assertUnexpectedElementQueries({ xml: after, queries: unexpectedQueries }),
		).not.toThrow()
		return { assertOn: 'target' as const }
	}

	runSclTestCases.withExport({ testCases, act })
})
