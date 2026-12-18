import { findByName } from '../integration-helpers'
import chain from './fixtures/placed-twice-chain.xml?raw'
import linkedLevels from './fixtures/placed-twice-linked-levels.xml?raw'
import linkedPair from './fixtures/placed-twice-linked-pair.xml?raw'
import projectChainTwice from './fixtures/placed-twice-project-chain-twice.xml?raw'
import projectCopiedBayLateIds from './fixtures/placed-twice-project-copied-bay-late-ids.xml?raw'
import projectCopiedBay from './fixtures/placed-twice-project-copied-bay.xml?raw'
import projectLinkedLevelsTwice from './fixtures/placed-twice-project-linked-levels-twice.xml?raw'
import projectMappedBay from './fixtures/placed-twice-project-mapped-bay.xml?raw'
import projectTwiceAndOnce from './fixtures/placed-twice-project-twice-and-once.xml?raw'
import projectTwoLevelsTwiceLateIds from './fixtures/placed-twice-project-two-levels-twice-late-ids.xml?raw'
import projectTwoLevelsTwice from './fixtures/placed-twice-project-two-levels-twice.xml?raw'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import { report } from '@/v2019C1/extensions/lifecycle/report'
import { runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { TopologyStructuralTag } from '@/v2019C1/constants'
import type { SclTest } from '@/v2019C1/test'

type Named = { tagName: TopologyStructuralTag; name: string }

type TestCase = SclTest.BaseXmlTestCase & {
	/** The project, holding the placements the case reads. */
	targetXml: string
	/** The element of the project the update starts from; none: it names no element of the project. */
	start?: Named
	/** Where a first placement would land; the project's first voltage level when absent. */
	anchor?: Named
	/** The refusal the report gives: its key, its reason and the ids of the placements it names, in order. */
	expectedRefusal?: { key: string; reason?: string; instances?: string[] }
}

const projectLevel: Named = { tagName: 'VoltageLevel', name: 'V1' }
const projectOtherLevel: Named = { tagName: 'VoltageLevel', name: 'V2' }
const projectSubstation: Named = { tagName: 'Substation', name: 'S1' }

const SEVERAL = { key: 'TARGET_INSTANCE_REQUIRED', reason: 'several-instances' } as const

// A template of several units placed more than once under one level, in whatever shape: the update would reconcile
// one frame holding copies of a unit, so it is refused from the level, the substation or no element named. The
// project is the document that holds the placements, read by the report alone.
describe('report.ssd - the shapes of a template of several units placed twice', () => {
	const testCases: SclTest.TestCases<TestCase> = {
		'a bay copied by hand with the lineage of its original, updated from the level: refused, the two copies':
			{
				sourceXml: linkedPair,
				targetXml: projectCopiedBay,
				start: projectLevel,
				expectedRefusal: { ...SEVERAL, instances: ['bay-b1', 'bay-b1-copy'] },
			},
		'… updated with no element of the project named: refused': {
			sourceXml: linkedPair,
			targetXml: projectCopiedBay,
			expectedRefusal: { ...SEVERAL, instances: ['bay-b1', 'bay-b1-copy'] },
		},
		'a chain of three bays placed twice, updated from the level: refused, every bay twice, in the template order':
			{
				sourceXml: chain,
				targetXml: projectChainTwice,
				start: projectLevel,
				expectedRefusal: {
					...SEVERAL,
					instances: [
						'bay-b1-first',
						'bay-b1-second',
						'bay-b2-first',
						'bay-b2-second',
						'bay-b3-first',
						'bay-b3-second',
					],
				},
			},
		'… updated from the substation: refused': {
			sourceXml: chain,
			targetXml: projectChainTwice,
			start: projectSubstation,
			expectedRefusal: {
				...SEVERAL,
				instances: [
					'bay-b1-first',
					'bay-b1-second',
					'bay-b2-first',
					'bay-b2-second',
					'bay-b3-first',
					'bay-b3-second',
				],
			},
		},
		'… updated with no element of the project named: refused, the same': {
			sourceXml: chain,
			targetXml: projectChainTwice,
			expectedRefusal: {
				...SEVERAL,
				instances: [
					'bay-b1-first',
					'bay-b1-second',
					'bay-b2-first',
					'bay-b2-second',
					'bay-b3-first',
					'bay-b3-second',
				],
			},
		},
		'two linked voltage levels placed twice, updated from the substation: refused, each level twice':
			{
				sourceXml: linkedLevels,
				targetXml: projectLinkedLevelsTwice,
				start: projectSubstation,
				anchor: projectSubstation,
				expectedRefusal: {
					...SEVERAL,
					instances: ['level-v1-first', 'level-v1-second', 'level-v2-first', 'level-v2-second'],
				},
			},
		'… updated with no element of the project named: refused, each level twice': {
			sourceXml: linkedLevels,
			targetXml: projectLinkedLevelsTwice,
			anchor: projectSubstation,
			expectedRefusal: {
				...SEVERAL,
				instances: ['level-v1-first', 'level-v1-second', 'level-v2-first', 'level-v2-second'],
			},
		},
		'a pair whose first bay is a mapped one and whose second is placed twice, updated from the level: refused, the second bay twice':
			{
				sourceXml: linkedPair,
				targetXml: projectMappedBay,
				start: projectLevel,
				expectedRefusal: { ...SEVERAL, instances: ['bay-b2-first', 'bay-b2-second'] },
			},
		'two levels each holding a unit twice, updated from the substation: refused, the first level in document order':
			{
				sourceXml: linkedPair,
				targetXml: projectTwoLevelsTwice,
				start: projectSubstation,
				expectedRefusal: { ...SEVERAL, instances: ['bay-v1-b1-first', 'bay-v1-b1-second'] },
			},
		'a bay copied by hand whose id sorts before its original, updated from the level: refused, the original first (document order)':
			{
				sourceXml: linkedPair,
				targetXml: projectCopiedBayLateIds,
				start: projectLevel,
				expectedRefusal: { ...SEVERAL, instances: ['bay-z-original', 'bay-a-copy'] },
			},
		'… updated with no element of the project named: refused, the original first': {
			sourceXml: linkedPair,
			targetXml: projectCopiedBayLateIds,
			expectedRefusal: { ...SEVERAL, instances: ['bay-z-original', 'bay-a-copy'] },
		},
		'two levels each holding a unit twice, the ids of the second level sorting first, updated from the substation: refused, the first level in document order':
			{
				sourceXml: linkedPair,
				targetXml: projectTwoLevelsTwiceLateIds,
				start: projectSubstation,
				expectedRefusal: { ...SEVERAL, instances: ['bay-z-v1-b1-first', 'bay-y-v1-b1-second'] },
			},
		'a level holding a unit twice, updated from another level holding the pair once: not refused': {
			sourceXml: linkedPair,
			targetXml: projectTwiceAndOnce,
			start: projectOtherLevel,
		},
	}

	async function act({ testCase, source, target }: SclTest.ActParams<TestCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const found = await source.query.lifecycle.sourceRoot.ssd()
		if (found.kind !== 'found') throw new Error('the template names one scope')
		const ref = found.ref as Scl.Ref<TopologyStructuralTag>
		const anchor = await findByName(target.query, testCase.anchor ?? projectLevel)
		const targetInstance = await startOf({ testCase, target })
		const outcome = await report(target.query, {
			verb: 'ssd',
			sourceQuery: source.query,
			ref,
			anchor,
			scenario: 'template',
			...(targetInstance ? { targetInstance } : {}),
		}).then(
			() => undefined,
			(error: unknown) => refusalOf(error),
		)
		expect(outcome).toEqual(testCase.expectedRefusal)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

/** The element of the project the case starts from, when it names one. */
async function startOf(params: {
	testCase: TestCase
	target: NonNullable<SclTest.ActParams<TestCase>['target']>
}): Promise<Scl.Ref<TopologyStructuralTag> | undefined> {
	const { testCase, target } = params
	return testCase.start ? findByName(target.query, testCase.start) : undefined
}

/** What the refusal says: its key, its reason and the ids of the placements it names. */
function refusalOf(error: unknown): TestCase['expectedRefusal'] {
	const refusal = toDialecteError(error)
	if (!refusal) return { key: String(error) }
	const instances = refusal.meta?.instances as { id: string }[] | undefined
	return {
		key: refusal.key,
		...(refusal.meta?.reason ? { reason: String(refusal.meta.reason) } : {}),
		...(instances ? { instances: instances.map(({ id }) => id) } : {}),
	}
}
