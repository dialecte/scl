import { findByName, reportAndApply } from '../integration-helpers'
import linkedPairDescribed from './fixtures/placed-twice-linked-pair-described.xml?raw'
import linkedPair from './fixtures/placed-twice-linked-pair.xml?raw'
import projectStrayFunction from './fixtures/placed-twice-project-stray-function.xml?raw'
import projectTwoLevels from './fixtures/placed-twice-project-two-levels.xml?raw'
import project from './fixtures/placed-twice-project.xml?raw'
import unlinkedPairDescribed from './fixtures/placed-twice-unlinked-pair-described.xml?raw'
import unlinkedPair from './fixtures/placed-twice-unlinked-pair.xml?raw'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import { allGroups } from '@/v2019C1/extensions/lifecycle/engine/diff'
import { ssd as updateSsd } from '@/v2019C1/extensions/lifecycle/update/transaction'
import { openSclDocument, runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { TopologyStructuralTag } from '@/v2019C1/constants'
import type { DiffReport } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'

type Named = { tagName: TopologyStructuralTag; name: string }

type TestCase = SclTest.BaseXmlTestCase & {
	targetXml: string
	/** The next revision of the template. */
	newerXml: string
	/** What is placed first, one placement each: the element of the template named, and the level it lands on (V1). */
	places: { named: Named; at?: Named }[]
	/** The element of the project the update starts from; none: the update names no element of the project. */
	start?: Named
	/** The element of the template the update names; none: the template's scope as the file gives it. */
	updateRef?: Named
	/** The update is the fork of the same revision. */
	scenario?: 'template' | 'fork'
	/** The consumer leaves out every group that moved. */
	skipMoved?: boolean
	/** The update verb runs on its own, with no report before it. */
	withoutReport?: boolean
	/** Refused as several instances: the units of the template placed more than once, by uuid, in template order. */
	refusedUnits?: string[]
}

const scaffolding: Named = { tagName: 'Substation', name: 'TEMPLATE' }
const bayOne: Named = { tagName: 'Bay', name: 'B1' }
const projectLevel: Named = { tagName: 'VoltageLevel', name: 'V1' }
const projectOtherLevel: Named = { tagName: 'VoltageLevel', name: 'V2' }
const projectSubstation: Named = { tagName: 'Substation', name: 'S1' }

const PAIR_UNITS = ['b1-uuid', 'b2-uuid']

// A template of several units placed twice under one level, its update started from a level or from nothing: the
// update would reconcile one frame holding two copies of a unit, so it is refused; what it names is the placements
// in the way, never a list to choose from.
describe('update.ssd - a template of several units placed twice under one level', () => {
	const testCases: SclTest.TestCases<TestCase> = {
		'a linked pair placed whole twice, updated from its level: refused, the two placements of each bay':
			{
				sourceXml: linkedPair,
				targetXml: project,
				newerXml: linkedPairDescribed,
				places: [{ named: scaffolding }, { named: scaffolding }],
				start: projectLevel,
				refusedUnits: PAIR_UNITS,
				expectedQueries: [
					'//default:VoltageLevel[@name="V1"][count(default:Bay[@templateUuid="b1-uuid"])=2][count(default:Bay[@templateUuid="b2-uuid"])=2]',
				],
				unexpectedQueries: ['//default:*[@desc="rev2"]'],
			},
		'… updated from its substation: refused': {
			sourceXml: linkedPair,
			targetXml: project,
			newerXml: linkedPairDescribed,
			places: [{ named: scaffolding }, { named: scaffolding }],
			start: projectSubstation,
			refusedUnits: PAIR_UNITS,
			expectedQueries: ['//default:VoltageLevel[@name="V1"][count(default:Bay)=4]'],
			unexpectedQueries: ['//default:*[@desc="rev2"]'],
		},
		'… updated with no element of the project named: refused': {
			sourceXml: linkedPair,
			targetXml: project,
			newerXml: linkedPairDescribed,
			places: [{ named: scaffolding }, { named: scaffolding }],
			refusedUnits: PAIR_UNITS,
			expectedQueries: ['//default:VoltageLevel[@name="V1"][count(default:Bay)=4]'],
			unexpectedQueries: ['//default:*[@desc="rev2"]'],
		},
		'… updated from its level, the groups that moved left out: refused all the same': {
			sourceXml: linkedPair,
			targetXml: project,
			newerXml: linkedPairDescribed,
			places: [{ named: scaffolding }, { named: scaffolding }],
			start: projectLevel,
			skipMoved: true,
			refusedUnits: PAIR_UNITS,
			expectedQueries: ['//default:VoltageLevel[@name="V1"][count(default:Bay)=4]'],
			unexpectedQueries: ['//default:*[@desc="rev2"]'],
		},
		'… updated by the update verb alone, with no report before it: refused': {
			sourceXml: linkedPair,
			targetXml: project,
			newerXml: linkedPairDescribed,
			places: [{ named: scaffolding }, { named: scaffolding }],
			start: projectLevel,
			withoutReport: true,
			refusedUnits: PAIR_UNITS,
			expectedQueries: ['//default:VoltageLevel[@name="V1"][count(default:Bay)=4]'],
			unexpectedQueries: ['//default:*[@desc="rev2"]'],
		},
		'two unlinked bays placed whole twice, updated from their level: refused': {
			sourceXml: unlinkedPair,
			targetXml: project,
			newerXml: unlinkedPairDescribed,
			places: [{ named: scaffolding }, { named: scaffolding }],
			start: projectLevel,
			refusedUnits: PAIR_UNITS,
			expectedQueries: ['//default:VoltageLevel[@name="V1"][count(default:Bay)=4]'],
			unexpectedQueries: ['//default:*[@desc="rev2"]'],
		},
		'… updated from their substation: refused': {
			sourceXml: unlinkedPair,
			targetXml: project,
			newerXml: unlinkedPairDescribed,
			places: [{ named: scaffolding }, { named: scaffolding }],
			start: projectSubstation,
			refusedUnits: PAIR_UNITS,
			expectedQueries: ['//default:VoltageLevel[@name="V1"][count(default:Bay)=4]'],
			unexpectedQueries: ['//default:*[@desc="rev2"]'],
		},
		'… updated with no element of the project named: refused, the same': {
			sourceXml: unlinkedPair,
			targetXml: project,
			newerXml: unlinkedPairDescribed,
			places: [{ named: scaffolding }, { named: scaffolding }],
			refusedUnits: PAIR_UNITS,
			expectedQueries: ['//default:VoltageLevel[@name="V1"][count(default:Bay)=4]'],
			unexpectedQueries: ['//default:*[@desc="rev2"]'],
		},
		'a template placed whole once and one of its bays placed again by its name, updated from the level: refused':
			{
				sourceXml: unlinkedPair,
				targetXml: project,
				newerXml: unlinkedPairDescribed,
				places: [{ named: scaffolding }, { named: bayOne }],
				start: projectLevel,
				refusedUnits: ['b1-uuid'],
				expectedQueries: [
					'//default:VoltageLevel[@name="V1"][count(default:Bay[@templateUuid="b1-uuid"])=2][count(default:Bay[@templateUuid="b2-uuid"])=1]',
				],
				unexpectedQueries: ['//default:*[@desc="rev2"]'],
			},
		'a pair placed once, updated from its level: not refused': {
			sourceXml: linkedPair,
			targetXml: project,
			newerXml: linkedPairDescribed,
			places: [{ named: scaffolding }],
			start: projectLevel,
			expectedQueries: [
				'//default:VoltageLevel[@name="V1"]/default:Bay[@name="B1"][@desc="rev2"]',
				'//default:VoltageLevel[@name="V1"]/default:Bay[@name="B2"][@desc="rev2"]',
			],
		},
		'a pair on each of two levels, updated from their substation: not refused, each level updated':
			{
				sourceXml: linkedPair,
				targetXml: projectTwoLevels,
				newerXml: linkedPairDescribed,
				places: [{ named: scaffolding }, { named: scaffolding, at: projectOtherLevel }],
				start: projectSubstation,
				expectedQueries: [
					'//default:VoltageLevel[@name="V1"]/default:Bay[@name="B1"][@desc="rev2"]',
					'//default:VoltageLevel[@name="V2"]/default:Bay[@name="B1"][@desc="rev2"]',
				],
			},
		'a bay placed alone twice by its name, updated from that bay: not refused': {
			sourceXml: unlinkedPair,
			targetXml: project,
			newerXml: unlinkedPairDescribed,
			places: [{ named: bayOne }, { named: bayOne }],
			start: projectLevel,
			updateRef: bayOne,
			expectedQueries: ['//default:VoltageLevel[@name="V1"][count(default:Bay)=2]'],
		},
		'two bays with a function each, placed twice, updated from one of its bays: not refused': {
			sourceXml: unlinkedPair,
			targetXml: project,
			newerXml: unlinkedPairDescribed,
			places: [{ named: scaffolding }, { named: scaffolding }],
			start: bayOne,
			updateRef: bayOne,
			expectedQueries: ['//default:VoltageLevel[@name="V1"][count(default:Bay)=4]'],
		},
		'a pair placed twice, forked from its level: not refused': {
			sourceXml: linkedPair,
			targetXml: project,
			newerXml: linkedPairDescribed,
			places: [{ named: scaffolding }, { named: scaffolding }],
			start: projectLevel,
			scenario: 'fork',
			expectedQueries: ['//default:VoltageLevel[@name="V1"]/default:Bay[@name="B1"]'],
		},
		'a pair placed once beside a stray copy of one of its functions, updated from the level: not refused':
			{
				sourceXml: unlinkedPair,
				targetXml: projectStrayFunction,
				newerXml: unlinkedPairDescribed,
				places: [{ named: scaffolding }],
				start: projectLevel,
				expectedQueries: [
					'//default:VoltageLevel[@name="V1"]/default:Bay[@name="X"]/default:Function[@name="F1"]',
				],
			},
	}

	async function act({
		testCase,
		source,
		target,
		project: sclProject,
	}: SclTest.ActParams<TestCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		const anchor = await findByName(target.query, projectLevel)
		await placeAll({ testCase, source, target, anchor })
		const newer = await openSclDocument({
			project: sclProject,
			xml: testCase.newerXml,
			label: 'next revision',
		})
		const { updateRef, targetInstance } = await namedRefs({ testCase, newer, target })
		const expected = await expectedRefusalOf({ testCase, target })
		const outcome = await update({
			testCase,
			newer,
			updateRef,
			anchor,
			target,
			targetInstance,
		}).then(
			() => undefined,
			(error: unknown) => refusalOf(error),
		)
		expect(outcome).toEqual(expected)
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

type Target = NonNullable<SclTest.ActParams<TestCase>['target']>
type Level = Scl.Ref<TopologyStructuralTag>

type Updating = {
	testCase: TestCase
	newer: Awaited<ReturnType<typeof openSclDocument>>
	updateRef: Scl.Ref<TopologyStructuralTag>
	anchor: Level
	target: Target
	targetInstance: Scl.Ref<TopologyStructuralTag> | undefined
}

/** What the case places, one placement after the other. */
async function placeAll(params: {
	testCase: TestCase
	source: SclTest.ActParams<TestCase>['source']
	target: Target
	anchor: Level
}): Promise<void> {
	const { testCase, source, target, anchor } = params
	for (const placed of testCase.places) {
		const ref = await findByName(source.query, placed.named)
		const at = placed.at ? await findByName(target.query, placed.at) : anchor
		// dialecte-allow act-repeats-call: some cases place the template twice, the update follows them
		await reportAndApply({
			document: target,
			lifecycle: {
				verb: 'ssd',
				sourceQuery: source.query,
				ref,
				anchor: at,
				scenario: 'instantiate',
			},
		})
	}
}

/** The element of the template the update names, and the element of the project it starts from. */
async function namedRefs(params: {
	testCase: TestCase
	newer: Awaited<ReturnType<typeof openSclDocument>>
	target: Target
}): Promise<{
	updateRef: Scl.Ref<TopologyStructuralTag>
	targetInstance: Scl.Ref<TopologyStructuralTag> | undefined
}> {
	const { testCase, newer, target } = params
	const found = await newer.query.lifecycle.sourceRoot.ssd()
	const updateRef = testCase.updateRef
		? await findByName(newer.query, testCase.updateRef)
		: found.kind === 'found'
			? (found.ref as Scl.Ref<TopologyStructuralTag>)
			: undefined
	if (!updateRef) throw new Error('the update names no element of the template')
	const targetInstance = testCase.start ? await findByName(target.query, testCase.start) : undefined
	return { updateRef, targetInstance }
}

/** The update, reported then applied, or run on its own: what a consumer does. */
async function update(params: Updating): Promise<void> {
	const { testCase, newer, updateRef, anchor, target, targetInstance } = params
	if (testCase.withoutReport) {
		await target.transaction(async function updateAlone(tx) {
			await updateSsd(tx, {
				sourceQuery: newer.query,
				targetParent: anchor,
				scopeRef: updateRef,
				scenario: 'template',
				...(targetInstance ? { targetInstance } : {}),
			})
		})
		return
	}
	await reportAndApply({
		document: target,
		lifecycle: {
			verb: 'ssd',
			sourceQuery: newer.query,
			ref: updateRef,
			anchor,
			scenario: testCase.scenario ?? 'template',
			...(targetInstance ? { targetInstance } : {}),
		},
		...(testCase.skipMoved ? { decide: skipEveryMovedGroup } : {}),
	})
}

/** The consumer's decisions: every group that moved is left out. */
function skipEveryMovedGroup(report: DiffReport): Map<string, 'skip'> {
	return new Map(
		allGroups(report)
			.filter((group) => group.change === 'moved')
			.map((group) => [group.id, 'skip' as const]),
	)
}

/** What the refusal says: its key, its reason and the placements it names. */
function refusalOf(
	error: unknown,
): { key?: string; reason?: unknown; instances?: unknown } | undefined {
	const refusal = toDialecteError(error)
	if (!refusal) return { key: String(error) }
	return { key: refusal.key, reason: refusal.meta?.reason, instances: refusal.meta?.instances }
}

/** The refusal the case expects: the placements of each unit it names, in the template's order, each in document order. */
async function expectedRefusalOf(params: {
	testCase: TestCase
	target: Target
}): Promise<ReturnType<typeof refusalOf>> {
	const { testCase, target } = params
	if (!testCase.refusedUnits) return undefined
	const instances: { tagName: string; id: string }[] = []
	for (const templateUuid of testCase.refusedUnits) {
		// dialecte-allow query-in-loop: one read per unit the case names, a handful
		const records = await target.query.any.findByAttributes({
			tagName: 'Bay',
			attributes: { templateUuid },
		})
		const inDocumentOrder = await inChildrenOrder({ target, records })
		instances.push(...inDocumentOrder.map(({ tagName, id }) => ({ tagName, id })))
	}
	return { key: 'TARGET_INSTANCE_REQUIRED', reason: 'several-instances', instances }
}

/** The records ordered as their parent lists them (the store reads them in id order, which is no document order). */
async function inChildrenOrder(params: {
	target: Target
	records: Awaited<ReturnType<Target['query']['any']['findByAttributes']>>
}) {
	const { target, records } = params
	const [first] = records
	if (!first?.parent) return records
	const parent = await target.query.any.getRecord(first.parent)
	const position = new Map((parent?.children ?? []).map(({ id }, index) => [id, index]))
	return [...records].sort((a, b) => (position.get(a.id) ?? 0) - (position.get(b.id) ?? 0))
}
