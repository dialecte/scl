import scopeResolution from './fixtures/scope-resolution.xml?raw'
import { isInScope, resolveTemplateScope, scopeWithin } from './resolve-template-scope'

import { describe, expect } from 'vitest'

import { scenarioPolicy } from '@/v2019C1/extensions/lifecycle/scenario-policy'
import { runSclTestCases } from '@/v2019C1/test'

import type { InstanceReader } from './instance.types'
import type { ResolveTemplateScopeAnswer, ScopeVerb, TemplateScope } from './template-scope.types'
import type { Scl } from '@/v2019C1/config'
import type { LifecycleScenario } from '@/v2019C1/extensions/lifecycle/contract.types'
import type { SclTest } from '@/v2019C1/test'
import type { AnyTreeRecord } from '@dialecte/core'

// scope-resolution.xml: Bay B1 holds two instances of the function template (one with a subfunction nested in a
// subfunction) and an instance of the application template; Bay B2 holds an instance of the function template, an
// application of another lineage and a function with no lineage, all under a VoltageLevel that is a frame instance.
const FUNCTION_LINEAGE = 'f0000000-0000-4000-8000-000000000001'
const APPLICATION_LINEAGE = 'a0000000-0000-4000-8000-000000000001'
const FRAME_LINEAGE = 'c0000000-0000-4000-8000-000000000001'

const sourceFunction = { tagName: 'Function', id: 'source-function' } as const
const sourceApplication = { tagName: 'Application', id: 'source-application' } as const
const sourceFrame = { tagName: 'VoltageLevel', id: 'source-voltage-level' } as const

/** The answer as data a table can state: sets as sorted lists, a refusal as its reason. */
type ExpectedScope =
	| { kind: 'whole' }
	| { kind: 'within'; roots: Scl.Ref<Scl.ElementsOf>[] }
	| { kind: 'instance'; root: Scl.Ref<Scl.ElementsOf>; composes: 'all' }
	| { kind: 'miss'; reason: 'no-instance' | 'not-an-instance' }
	| { kind: 'refused'; reason: 'not-an-instance' }

describe('resolveTemplateScope and isInScope', () => {
	type TestCase = SclTest.BaseXmlTestCase & {
		verb: ScopeVerb
		ref: Scl.Ref<Scl.ElementsOf>
		sourceUuid: string
		scenario?: LifecycleScenario
		targetInstance?: Scl.Ref<Scl.ElementsOf>
		expectedScope: ExpectedScope
		/** Record ids said in or out of the scope, once resolved. */
		membership?: Record<string, 'in' | 'out'>
	}

	const testCases: SclTest.TestCases<TestCase> = {
		// the template rollout: the function instances of both Bays
		'no target → whole': {
			sourceXml: scopeResolution,
			verb: 'fsd',
			ref: sourceFunction,
			sourceUuid: FUNCTION_LINEAGE,
			expectedScope: { kind: 'whole' },
			membership: { 'function-instance-bay-a': 'in', 'function-instance-bay-b': 'in' },
		},
		// B2 holds an instance, yet instantiate reads no target
		'an instantiate given a Bay target → whole, the target is not read': {
			sourceXml: scopeResolution,
			verb: 'fsd',
			ref: sourceFunction,
			sourceUuid: FUNCTION_LINEAGE,
			scenario: 'instantiate',
			targetInstance: { tagName: 'Bay', id: 'bay-a' },
			expectedScope: { kind: 'whole' },
			membership: { 'function-instance-bay-b': 'in' },
		},
		// B1 and B2 each hold an instance of the function template
		'a Bay target → within the Bay, a Function of another Bay out': {
			sourceXml: scopeResolution,
			verb: 'fsd',
			ref: sourceFunction,
			sourceUuid: FUNCTION_LINEAGE,
			targetInstance: { tagName: 'Bay', id: 'bay-a' },
			expectedScope: { kind: 'within', roots: [{ tagName: 'Bay', id: 'bay-a' }] },
			membership: {
				'bay-a': 'in',
				'function-instance-bay-a': 'in',
				'subfunction-in-function-bay-a': 'in',
				'function-instance-bay-b': 'out',
				'voltage-level-frame-instance': 'out',
			},
		},
		// F1 holds a SubFunction; the Bay holds a second instance, F2
		'a SubFunction target in the instance F1 → the instance F1': {
			sourceXml: scopeResolution,
			verb: 'fsd',
			ref: sourceFunction,
			sourceUuid: FUNCTION_LINEAGE,
			targetInstance: { tagName: 'SubFunction', id: 'subfunction-in-function-bay-a' },
			expectedScope: {
				kind: 'instance',
				root: { tagName: 'Function', id: 'function-instance-bay-a' },
				composes: 'all',
			},
			membership: {
				'function-instance-bay-a': 'in',
				'subfunction-in-subfunction-bay-a': 'in',
				'second-function-instance-bay-a': 'out',
				'bay-a': 'out',
			},
		},
		// F1's SubFunction holds a SubFunction
		'a SubFunction inside a SubFunction of F1 → the instance F1': {
			sourceXml: scopeResolution,
			verb: 'fsd',
			ref: sourceFunction,
			sourceUuid: FUNCTION_LINEAGE,
			targetInstance: { tagName: 'SubFunction', id: 'subfunction-in-subfunction-bay-a' },
			expectedScope: {
				kind: 'instance',
				root: { tagName: 'Function', id: 'function-instance-bay-a' },
				composes: 'all',
			},
			membership: { 'function-instance-bay-a': 'in', 'second-function-instance-bay-a': 'out' },
		},
		// B2's function `Own` carries no lineage; the Bay above carries none either
		'a SubFunction in a Function with no lineage → miss not-an-instance, the climb stops at the Bay':
			{
				sourceXml: scopeResolution,
				verb: 'fsd',
				ref: sourceFunction,
				sourceUuid: FUNCTION_LINEAGE,
				targetInstance: { tagName: 'SubFunction', id: 'subfunction-in-function-without-lineage' },
				expectedScope: { kind: 'miss', reason: 'not-an-instance' },
			},
		// the VoltageLevel is an instance of the frame template and holds both Bays
		'a Bay target inside a VoltageLevel frame instance → within the Bay, the VoltageLevel frame out':
			{
				sourceXml: scopeResolution,
				verb: 'ssd',
				ref: sourceFrame,
				sourceUuid: FRAME_LINEAGE,
				targetInstance: { tagName: 'Bay', id: 'bay-a' },
				expectedScope: { kind: 'within', roots: [{ tagName: 'Bay', id: 'bay-a' }] },
				membership: {
					'bay-a': 'in',
					'function-instance-bay-a': 'in',
					'application-instance-bay-a': 'in',
					'voltage-level-frame-instance': 'out',
					'function-instance-bay-b': 'out',
				},
			},
		// B1's application carries the application lineage
		'an Application target that is an instance → the instance, with what it composes': {
			sourceXml: scopeResolution,
			verb: 'asd',
			ref: sourceApplication,
			sourceUuid: APPLICATION_LINEAGE,
			targetInstance: { tagName: 'Application', id: 'application-instance-bay-a' },
			expectedScope: {
				kind: 'instance',
				root: { tagName: 'Application', id: 'application-instance-bay-a' },
				composes: 'all',
			},
			membership: {
				'application-instance-bay-a': 'in',
				'application-bay-a-role': 'in',
				'function-instance-bay-a': 'out',
			},
		},
		// B2's application carries another lineage
		'an Application target of another lineage → miss not-an-instance': {
			sourceXml: scopeResolution,
			verb: 'asd',
			ref: sourceApplication,
			sourceUuid: APPLICATION_LINEAGE,
			targetInstance: { tagName: 'Application', id: 'application-of-another-lineage-bay-b' },
			expectedScope: { kind: 'miss', reason: 'not-an-instance' },
		},
		// a LNode is no instance and holds none: no verb admits it
		'a LNode target → refused not-an-instance, whatever the scenario': {
			sourceXml: scopeResolution,
			verb: 'fsd',
			ref: sourceFunction,
			sourceUuid: FUNCTION_LINEAGE,
			scenario: 'fork',
			targetInstance: { tagName: 'LNode', id: 'lnode-in-function-bay-a' },
			expectedScope: { kind: 'refused', reason: 'not-an-instance' },
		},
		// B2's SubFunction sits in the function instance of B2
		'a SubFunction target under another Bay than the one first read → the instance found by the climb':
			{
				sourceXml: scopeResolution,
				verb: 'fsd',
				ref: sourceFunction,
				sourceUuid: FUNCTION_LINEAGE,
				targetInstance: { tagName: 'SubFunction', id: 'subfunction-in-function-bay-b' },
				expectedScope: {
					kind: 'instance',
					root: { tagName: 'Function', id: 'function-instance-bay-b' },
					composes: 'all',
				},
				membership: { 'function-instance-bay-b': 'in', 'function-instance-bay-a': 'out' },
			},
	}

	runSclTestCases.withoutExport<TestCase>({
		testCases,
		act: async ({ source, testCase }) => {
			const found = await source.transaction(async function resolveAndTest(tx) {
				const answer = await resolveTemplateScope(tx, {
					verb: testCase.verb,
					ref: testCase.ref,
					targetInstance: testCase.targetInstance,
					policy: scenarioPolicy({ scenario: testCase.scenario }),
					sourceUuid: testCase.sourceUuid,
				})
				const membership = await membershipOf({ reader: tx, answer, ids: testCase.membership })
				return { scope: expectedFormOf(answer), membership }
			})

			expect(found.scope).toEqual(testCase.expectedScope)
			expect(found.membership).toEqual(testCase.membership ?? {})
		},
	})
})

describe('scopeWithin and isInScope: the instances one operation owns', () => {
	type TestCase = SclTest.BaseXmlTestCase & {
		roots: Scl.Ref<Scl.ElementsOf>[]
		/** Record ids said in or out of the scope. */
		membership: Record<string, 'in' | 'out'>
	}

	const testCases: SclTest.TestCases<TestCase> = {
		// the two Functions of B1 are owned; the Bay and its application are not
		'an owned list of two Functions in one Bay → those two, the Bay frame out': {
			sourceXml: scopeResolution,
			roots: [
				{ tagName: 'Function', id: 'function-instance-bay-a' },
				{ tagName: 'Function', id: 'second-function-instance-bay-a' },
			],
			membership: {
				'function-instance-bay-a': 'in',
				'subfunction-in-subfunction-bay-a': 'in',
				'second-function-instance-bay-a': 'in',
				'bay-a': 'out',
				'application-instance-bay-a': 'out',
				'function-instance-bay-b': 'out',
			},
		},
	}

	runSclTestCases.withoutExport<TestCase>({
		testCases,
		act: async ({ source, testCase }) => {
			const scope = scopeWithin({ roots: testCase.roots })
			const membership = await source.transaction(async function testMembership(tx) {
				return membershipOf({ reader: tx, answer: scope, ids: testCase.membership })
			})
			expect(scope).toEqual({ kind: 'within', roots: testCase.roots })
			expect(membership).toEqual(testCase.membership)
		},
	})
})

/** The answer in the form a table states it. */
function expectedFormOf(answer: ResolveTemplateScopeAnswer): ExpectedScope {
	if ('refused' in answer)
		return { kind: 'refused', reason: answer.refused.reason as 'not-an-instance' }
	if (answer.kind === 'within') return { kind: 'within', roots: [...answer.roots] }
	return answer
}

/** Each listed record said in or out of the scope, the answer being a scope; nothing for a miss or a refusal. */
async function membershipOf(params: {
	reader: InstanceReader
	answer: ResolveTemplateScopeAnswer
	ids: Record<string, 'in' | 'out'> | undefined
}): Promise<Record<string, 'in' | 'out'>> {
	const { reader, answer, ids } = params
	if (!ids || 'refused' in answer || answer.kind === 'miss') return {}
	const root = await reader.any.getTree({
		tagName: 'SCL',
		id: 'project',
	} as Scl.Ref<Scl.ElementsOf>)
	const records = new Map(flattenTree(root).map((record) => [record.id, record]))
	const cache = new Map<string, boolean>()
	const membership: Record<string, 'in' | 'out'> = {}
	for (const id of Object.keys(ids)) {
		const record = records.get(id)
		if (!record) throw new Error(`the fixture holds no record ${id}`)
		const inScope = await isInScope(reader, { scope: answer as TemplateScope, record, cache })
		membership[id] = inScope ? 'in' : 'out'
	}
	return membership
}

function flattenTree(node: AnyTreeRecord | undefined): AnyTreeRecord[] {
	if (!node) return []
	return [node, ...node.tree.flatMap(flattenTree)]
}
