import rolesXml from '../integration/copy/fixtures/a-function-in-roles.xml?raw'
import overTwoBaysXml from '../integration/copy/fixtures/an-application-over-two-bays.xml?raw'
import applicationsXml from '../integration/copy/fixtures/applications-to-copy.xml?raw'
import applicationsToMoveXml from '../move/fixtures/applications-with-functions-to-move.xml?raw'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import { apply } from '@/v2019C1/extensions/lifecycle/apply'
import { findComposedFunctionRefs } from '@/v2019C1/extensions/lifecycle/instance'
import { readApplicationSourceLevels } from '@/v2019C1/extensions/lifecycle/layers/application'
import { report } from '@/v2019C1/extensions/lifecycle/report'
import { runSclTestCases } from '@/v2019C1/test'

import type { DecisionMapping } from './mapping.types'
import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

function ref<GenericTag extends Scl.ElementsOf>(
	tagName: GenericTag,
	recordId: string,
): Scl.Ref<GenericTag> {
	return { tagName, id: recordId } as Scl.Ref<GenericTag>
}

type LevelsCase = SclTest.BaseXmlTestCase & {
	application: Scl.Ref<'Application'>
	anchor: Scl.Ref<Scl.ElementsOf>
	/** The source ids of the level rows the copy report lists, and of the levels the level guard reads. */
	levels: string[]
	/** The source ids of the rows the copy may create. */
	may: string[]
}

// An application copy lists a row per level its functions sit on, when they are several; a copy creates none of them.
describe('copyCreatesNone - the level rows of an application copy are the levels the level guard reads', () => {
	const testCases: SclTest.TestCases<LevelsCase> = {
		// an-application-over-two-bays.xml: A2 composes F1 (in B1) and F4 (in B3)
		'A2 over two bays → the rows it creates none of are the level rows, and the levels the guard reads':
			{
				sourceXml: overTwoBaysXml,
				application: ref('Application', 'a2'),
				anchor: ref('VoltageLevel', 'vl2'),
				levels: ['b1', 'b3'],
				may: [],
			},
		// applications-to-copy.xml: A1 composes F1 and F2, both in B1
		'A1 over one level → no row, no level the guard reads': {
			sourceXml: applicationsXml,
			application: ref('Application', 'a1'),
			anchor: ref('Bay', 'b2'),
			levels: [],
			may: ['r'],
		},
	}

	async function act({ source, testCase }: SclTest.ActParams<LevelsCase>): Promise<void> {
		const reported = await report(source.query, {
			verb: 'asd',
			scenario: 'copy',
			sourceQuery: source.query,
			ref: testCase.application,
			anchor: testCase.anchor,
		})
		const functionRefs = await findComposedFunctionRefs(source.query, testCase.application)
		const read = await readApplicationSourceLevels({
			sourceQuery: source.query,
			applicationRef: testCase.application,
			functionRefs,
		})
		// the report marks a row `canCreate: false` where the copy creates none, by the one rule
		const none = reported.mappings.filter((mapping) => mapping.canCreate === false)
		const may = reported.mappings.filter((mapping) => mapping.canCreate === true)
		const guardRead = read.length > 1 ? read.map((level) => level.sourceRef.id) : []
		expect({
			none: none.map((mapping) => mapping.id).sort(),
			may: may.map((mapping) => mapping.id).sort(),
			guardRead: guardRead.sort(),
		}).toEqual({ none: testCase.levels, may: testCase.may, guardRead: testCase.levels })
	}

	runSclTestCases.withoutExport({ testCases, act })
})

type FunctionRowsCase = SclTest.BaseXmlTestCase & {
	/** The source ids of the rows the copy creates none of, and of the rows it may create. */
	expected: { none: string[]; may: string[] }
}

// The rows a function copy creates none of are the role containers and nothing else.
describe('query.lifecycle.report - the rows a function copy creates none of are the roles', () => {
	const testCases: SclTest.TestCases<FunctionRowsCase> = {
		// a-function-in-roles.xml: F1 sits in the category C1 and in the roles R and R2 (through SF1)
		'F1 copied under B2 → the roles R and R2 create none, the category may be created': {
			sourceXml: rolesXml,
			expected: { none: ['r', 'r2'], may: ['c1'] },
		},
	}

	async function act({ source, testCase }: SclTest.ActParams<FunctionRowsCase>): Promise<void> {
		const reported = await report(source.query, {
			verb: 'fsd',
			scenario: 'copy',
			sourceQuery: source.query,
			ref: ref('Function', 'f1'),
			anchor: ref('Bay', 'b2'),
		})
		const none = reported.mappings.filter((mapping) => mapping.canCreate === false)
		const may = reported.mappings.filter((mapping) => mapping.canCreate === true)
		expect({
			none: none.map((mapping) => mapping.id).sort(),
			may: may.map((mapping) => mapping.id).sort(),
		}).toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

type OneLevelCase = SclTest.BaseXmlTestCase & { expected: string }

// A1 composes F1 and F2, both in B1: no level row, so `b1` names no row of the copy.
describe('query.lifecycle.report - an application copy over one level refuses a created level as unknown', () => {
	const testCases: SclTest.TestCases<OneLevelCase> = {
		// applications-to-copy.xml: A1 composes F1 and F2, both in B1
		'A1 copied over one level, b1 chosen to be created → MAPPING_CHOICE_UNKNOWN': {
			sourceXml: applicationsXml,
			expected: 'MAPPING_CHOICE_UNKNOWN',
		},
	}

	async function act({ source, testCase }: SclTest.ActParams<OneLevelCase>): Promise<void> {
		const refused = await report(source.query, {
			verb: 'asd',
			scenario: 'copy',
			sourceQuery: source.query,
			ref: ref('Application', 'a1'),
			anchor: ref('Bay', 'b2'),
			resolution: { mappings: new Map([['b1', { create: {} }]]) },
		}).then(
			() => 'reported',
			(error: unknown) => toDialecteError(error)?.key ?? String(error),
		)
		expect(refused).toBe(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

describe('tx.lifecycle.apply - an application copy over one level refuses a created level as unknown', () => {
	const testCases: SclTest.TestCases<OneLevelCase> = {
		// applications-to-copy.xml: A1 composes F1 and F2, both in B1
		'A1 copied over one level, b1 chosen to be created → MAPPING_CHOICE_UNKNOWN, the preparation refused':
			{
				sourceXml: applicationsXml,
				expected: 'MAPPING_CHOICE_UNKNOWN',
			},
	}

	async function act({ source, testCase }: SclTest.ActParams<OneLevelCase>): Promise<void> {
		const target = {
			verb: 'asd',
			scenario: 'copy',
			sourceQuery: source.query,
			ref: ref('Application', 'a1'),
			anchor: ref('Bay', 'b2'),
		} as const
		const reported = await report(source.query, target)
		const resolution = { mappings: new Map([['b1', { create: {} }]]) }
		const refused = await source
			.prepare(async function applyIt(tx) {
				await apply(tx, { ...target, report: reported, resolution })
			})
			.then(
				() => 'applied',
				(error: unknown) => toDialecteError(error)?.key ?? String(error),
			)
		expect(refused).toBe(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

type LevelChoiceCase = SclTest.BaseXmlTestCase & {
	/** The source id of the level row, and what the consumer chose for it. */
	choice: [string, DecisionMapping]
	/** What the level guard answers for it, the same for every caller. */
	refused: string
}

// The three callers of the level guard, the copy report, the copy apply and the application move, refuse a level choice
// alike: a level created, a level outside where the paste lands.
const COPY_LEVEL_CHOICES: SclTest.TestCases<LevelChoiceCase> = {
	// A2 composes F1 (in S1/VL1/B1) and F4 (in S1/VL1/B3); S1/VL2 holds B1, B9 and a Function named B3
	'A2 pasted under VL2, the row of B3 chosen to be created → OPTION_NOT_AVAILABLE': {
		sourceXml: overTwoBaysXml,
		choice: ['b3', { create: {} }],
		refused: 'OPTION_NOT_AVAILABLE',
	},
	// B3 of VL1 is outside VL2
	'A2 pasted under VL2, the row of B3 chosen onto the B3 of VL1 → MAPPING_CHOICE_NOT_A_CANDIDATE': {
		sourceXml: overTwoBaysXml,
		choice: ['b3', { existing: ref('Bay', 'b3') }],
		refused: 'MAPPING_CHOICE_NOT_A_CANDIDATE',
	},
}

describe('query.lifecycle.report - a level choice of an application copy, as the level guard refuses it', () => {
	async function act({ source, testCase }: SclTest.ActParams<LevelChoiceCase>): Promise<void> {
		const refused = await report(source.query, {
			verb: 'asd',
			scenario: 'copy',
			sourceQuery: source.query,
			ref: ref('Application', 'a2'),
			anchor: ref('VoltageLevel', 'vl2'),
			resolution: { mappings: new Map([testCase.choice]) },
		}).then(
			() => 'reported',
			(error: unknown) => toDialecteError(error)?.key ?? String(error),
		)
		expect(refused).toBe(testCase.refused)
	}

	runSclTestCases.withoutExport({ testCases: COPY_LEVEL_CHOICES, act })
})

describe('tx.lifecycle.apply - a level choice of an application copy, as the level guard refuses it', () => {
	async function act({ source, testCase }: SclTest.ActParams<LevelChoiceCase>): Promise<void> {
		const target = {
			verb: 'asd',
			scenario: 'copy',
			sourceQuery: source.query,
			ref: ref('Application', 'a2'),
			anchor: ref('VoltageLevel', 'vl2'),
		} as const
		const reported = await report(source.query, target)
		const resolution = { mappings: new Map([testCase.choice]) }
		const refused = await source
			.prepare(async function applyIt(tx) {
				await apply(tx, { ...target, report: reported, resolution })
			})
			.then(
				() => 'applied',
				(error: unknown) => toDialecteError(error)?.key ?? String(error),
			)
		expect(refused).toBe(testCase.refused)
	}

	runSclTestCases.withoutExport({ testCases: COPY_LEVEL_CHOICES, act })
})

describe('tx.lifecycle.reportMove - a level choice of an application move, as the level guard refuses it', () => {
	const testCases: SclTest.TestCases<LevelChoiceCase> = {
		// A6 composes F5 (in S1/VL1/B1); the row of VL1 is a level of the source
		'A6 moved under VL2, the row of VL1 chosen to be created → OPTION_NOT_AVAILABLE': {
			sourceXml: applicationsToMoveXml,
			choice: ['vl1', { create: {} }],
			refused: 'OPTION_NOT_AVAILABLE',
		},
		// VL3 is outside VL2
		'A6 moved under VL2, the row of VL1 chosen onto VL3 → MAPPING_CHOICE_NOT_A_CANDIDATE': {
			sourceXml: applicationsToMoveXml,
			choice: ['vl1', { existing: ref('VoltageLevel', 'vl3') }],
			refused: 'MAPPING_CHOICE_NOT_A_CANDIDATE',
		},
	}

	async function act({ source, testCase }: SclTest.ActParams<LevelChoiceCase>): Promise<void> {
		let refused = 'reported'
		await source
			.prepare(async function reportTheMove(tx) {
				const reported = await tx.lifecycle.reportMove({
					ref: ref('Application', 'a6'),
					parent: ref('VoltageLevel', 'vl2'),
					decisionMappings: new Map([testCase.choice]),
				})
				refused = reported.refusals[0]?.key ?? 'reported'
			})
			.then((prepared) => prepared.discard())
		expect(refused).toBe(testCase.refused)
	}

	runSclTestCases.withoutExport({ testCases, act })
})
