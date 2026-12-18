import applicationsXml from './fixtures/applications-with-functions-to-move.xml?raw'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { ApplyMoveParams } from './move.types'
import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

// applications-with-functions-to-move.xml: S1/VL1 holds in its Private A1 (F1, F2), A2 (F2), A6 (F5), A7 (nothing), A10
// (SF1 of F1), A11 (F6) and the AllocationRole R1 naming F1 and F6; B1 holds F1 (SF1), F5 and F6 (SF6), B2 holds F2. VL2
// holds B1 and B2, VL3 holds B7 and a Function named F5; LN1 is a Line.

function ref<GenericTag extends Scl.ElementsOf>(tagName: GenericTag, id: string) {
	return { tagName, id } as Scl.Ref<GenericTag>
}

// Moving an Application moves the Functions it composes with it, each to the level its source level mirrors under the
// new parent, in one transaction; a Function another Application composes too stays where it is.
describe('tx.lifecycle.applyMove - an Application moves with the Functions it composes', () => {
	type AppliedCase = SclTest.BaseXmlTestCase & { move: ApplyMoveParams }

	const testCases: SclTest.TestCases<AppliedCase> = {
		// A6 sits on VL1, its Function F5 on B1 below it: the mirror of B1 under VL2 is VL2/B1
		'A6 (on VL1, F5 on B1) to VL2 → A6 in VL2, F5 on VL2/B1 by name, F5 gone from VL1/B1': {
			sourceXml: applicationsXml,
			move: { ref: ref('Application', 'a6'), parent: ref('VoltageLevel', 'vl2') },
			expectedQueries: [
				'//default:VoltageLevel[@name="VL2"]/default:Private/v2019C1:Application[@name="A6"][@uuid="a6"]',
				'//default:VoltageLevel[@name="VL2"]/default:Bay[@name="B1"]/default:Function[@name="F5"][@uuid="f5"]',
				'//default:VoltageLevel[@name="VL2"]//v2019C1:FunctionRef[@function="S1/VL2/B1/F5"][@functionUuid="f5"]',
			],
			unexpectedQueries: [
				'//default:VoltageLevel[@name="VL1"]/default:Bay[@name="B1"]/default:Function[@name="F5"]',
			],
		},
		// F2 is composed by A2 too, F1 holds SF1 which A10 composes: both stay, A1 moves alone
		'A1 to VL2 → F2 (composed by A2) and F1 (its SF1 composed by A10) stay, A1 moves alone': {
			sourceXml: applicationsXml,
			move: { ref: ref('Application', 'a1'), parent: ref('VoltageLevel', 'vl2') },
			expectedQueries: [
				'//default:VoltageLevel[@name="VL2"]/default:Private/v2019C1:Application[@name="A1"]',
				'//default:VoltageLevel[@name="VL1"]/default:Bay[@name="B1"]/default:Function[@uuid="f1"]/default:SubFunction[@uuid="sf1"]',
				'//default:VoltageLevel[@name="VL1"]/default:Bay[@name="B2"]/default:Function[@uuid="f2"]',
				'//v2019C1:Application[@name="A10"]//v2019C1:FunctionRef[@functionUuid="sf1"][@function="S1/VL1/B1/F1/SF1"]',
			],
			unexpectedQueries: ['//default:VoltageLevel[@name="VL2"]//default:Function'],
		},
		'A11 to VL2 → F6 with SF6 on VL2/B1, R1 left on VL1 names F6 at its new path, F1 unchanged': {
			sourceXml: applicationsXml,
			move: { ref: ref('Application', 'a11'), parent: ref('VoltageLevel', 'vl2') },
			expectedQueries: [
				'//default:VoltageLevel[@name="VL2"]/default:Bay[@name="B1"]/default:Function[@uuid="f6"]/default:SubFunction[@uuid="sf6"]',
				'//v2019C1:AllocationRole[@name="R1"]/v2019C1:FunctionRef[@functionUuid="f6"][@function="S1/VL2/B1/F6"]',
				'//v2019C1:AllocationRole[@name="R1"]/v2019C1:FunctionRef[@functionUuid="f1"][@function="S1/VL1/B1/F1"]',
			],
			unexpectedQueries: [
				'//default:VoltageLevel[@name="VL1"]/default:Bay[@name="B1"]/default:Function[@uuid="f6"]',
			],
		},
		// F5 sits on B1 already: the Application lands there, nothing follows
		'A6 to the bay VL1/B1, where F5 already is → F5 stays on B1, A6 under B1': {
			sourceXml: applicationsXml,
			move: { ref: ref('Application', 'a6'), parent: ref('Bay', 'b1') },
			expectedQueries: [
				'//default:Bay[@name="B1"]/default:Private/v2019C1:Application[@name="A6"]',
				'//default:Bay[@name="B1"]/default:Function[@uuid="f5"]',
			],
		},
		'A6 to the bay VL1/B3 → F5 under B3 itself, with A6': {
			sourceXml: applicationsXml,
			move: { ref: ref('Application', 'a6'), parent: ref('Bay', 'b3') },
			expectedQueries: [
				'//default:Bay[@name="B3"]/default:Function[@uuid="f5"]',
				'//default:Bay[@name="B3"]/default:Private/v2019C1:Application[@name="A6"]',
			],
		},
		// VL3 holds no Bay B1 (the row falls back on VL3 itself) and a Function named F5
		'A6 to VL3, no B1 there and an F5 → F5 under VL3 itself, numbered F5_1': {
			sourceXml: applicationsXml,
			move: { ref: ref('Application', 'a6'), parent: ref('VoltageLevel', 'vl3') },
			expectedQueries: [
				'//default:VoltageLevel[@name="VL3"]/default:Function[@name="F5_1"][@uuid="f5"]',
				'//default:VoltageLevel[@name="VL3"]/default:Function[@name="F5"][@uuid="f5x"]',
			],
		},
		// a Line is no level of the topology: the Functions land under it, as a copy lands them
		'A11 to the Line LN1 → F6 under LN1 with A11': {
			sourceXml: applicationsXml,
			move: { ref: ref('Application', 'a11'), parent: ref('Line', 'ln1') },
			expectedQueries: [
				'//default:Line[@name="LN1"]/default:Function[@uuid="f6"]',
				'//default:Line[@name="LN1"]/default:Private/v2019C1:Application[@name="A11"]',
			],
		},
		'A2 to VL2, its only Function F2 shared with A1 → A2 moves alone, F2 stays': {
			sourceXml: applicationsXml,
			move: { ref: ref('Application', 'a2'), parent: ref('VoltageLevel', 'vl2') },
			expectedQueries: [
				'//default:VoltageLevel[@name="VL2"]/default:Private/v2019C1:Application[@name="A2"]',
				'//default:VoltageLevel[@name="VL1"]/default:Bay[@name="B2"]/default:Function[@uuid="f2"]',
			],
			unexpectedQueries: ['//default:VoltageLevel[@name="VL2"]//default:Function'],
		},
		'A7, composing nothing, to VL2 → moves alone': {
			sourceXml: applicationsXml,
			move: { ref: ref('Application', 'a7'), parent: ref('VoltageLevel', 'vl2') },
			expectedQueries: [
				'//default:VoltageLevel[@name="VL2"]/default:Private/v2019C1:Application[@name="A7"]',
			],
			unexpectedQueries: ['//default:VoltageLevel[@name="VL2"]//default:Function'],
		},
		// a FunctionRef may name a SubFunction: it is no Function of the composed set, it stays with its Function
		'A10 (naming SF1) to VL2 → SF1 stays under F1': {
			sourceXml: applicationsXml,
			move: { ref: ref('Application', 'a10'), parent: ref('VoltageLevel', 'vl2') },
			expectedQueries: [
				'//default:VoltageLevel[@name="VL1"]/default:Bay[@name="B1"]/default:Function[@uuid="f1"]/default:SubFunction[@uuid="sf1"]',
			],
			unexpectedQueries: ['//default:VoltageLevel[@name="VL2"]//default:SubFunction'],
		},
		'A6 to VL1, the parent it has → nothing moves, F5 stays on B1': {
			sourceXml: applicationsXml,
			move: { ref: ref('Application', 'a6'), parent: ref('VoltageLevel', 'vl1') },
			expectedQueries: [
				'//default:VoltageLevel[@name="VL1"]/default:Bay[@name="B1"]/default:Function[@uuid="f5"]',
			],
		},
	}

	async function act({
		testCase,
		source,
	}: SclTest.ActParams<AppliedCase>): Promise<SclTest.ActResult> {
		const committed = source
			.transaction(async function applyTheMove(tx) {
				await tx.lifecycle.applyMove(testCase.move)
			})
			.then(() => 'committed')
		await expect(committed).resolves.toBe('committed')
		return { assertOn: 'source' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// The level a Function lands on is chosen as a copy's is: a level to create is refused, nothing written.
describe('tx.lifecycle.applyMove - a choice for a level row refused as a copy refuses it', () => {
	type RefusedCase = SclTest.BaseXmlTestCase & { move: ApplyMoveParams; expected: string }

	const testCases: SclTest.TestCases<RefusedCase> = {
		'A6 to VL2, the row of VL1 chosen to be created → OPTION_NOT_AVAILABLE': {
			sourceXml: applicationsXml,
			move: {
				ref: ref('Application', 'a6'),
				parent: ref('VoltageLevel', 'vl2'),
				decisionMappings: new Map([['vl1', { create: {} }]]),
			},
			expected: 'OPTION_NOT_AVAILABLE',
		},
	}

	async function act({ testCase, source }: SclTest.ActParams<RefusedCase>): Promise<void> {
		const refused = source
			.transaction(async function applyTheMove(tx) {
				await tx.lifecycle.applyMove(testCase.move)
			})
			.then(
				() => 'committed',
				(error: unknown) => toDialecteError(error)?.key ?? String(error),
			)
		await expect(refused).resolves.toBe(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})
