import { expectCommitted, expectRefusedAs } from './__tests__/received-dataflow-ieds-test-steps'
import receivedIedsInSubstationAndCommunication from './fixtures/received-ieds-in-substation-and-communication.xml?raw'

import { describe } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { WriteTestCase } from './__tests__/received-dataflow-ieds-test-steps.types'
import type { SectionRefusedTestCase } from './__tests__/received-ied-sections-test-steps.types'
import type { SclTest } from '@/v2019C1/test'

const FIXTURE = { sourceXml: receivedIedsInSubstationAndCommunication }

const BINDING_F_XCBR1 = {
	iedName: 'F',
	ldInst: 'LD0',
	prefix: '',
	lnClass: 'XCBR',
	lnInst: '1',
	lnUuid: 'f-xcbr1-uuid',
}

const BINDING_X_XCBR1 = {
	iedName: 'X',
	ldInst: 'LD0',
	prefix: '',
	lnClass: 'XCBR',
	lnInst: '1',
	lnUuid: 'x-xcbr1-uuid',
}

const BINDING_S_CSWI2 = {
	iedName: 'S',
	ldInst: 'LD0',
	prefix: '',
	lnClass: 'CSWI',
	lnInst: '2',
	lnUuid: 's-cswi2-uuid',
}

// received-ieds-in-substation-and-communication.xml: this project is "OWN"; F (fix) and X (dataflow) are received from
// the project "OTHER". The links between their logical nodes and the substation are fixed for this project: an LNode
// bound to one of them (by its name, or by its lnUuid naming one of their logical nodes) is never created, deleted,
// rebound or edited, and no LNode is bound to them. The commit refuses such a write (LNODE_BINDING_FIXED), naming the IED
// and the record.
describe('commit - an LN link to a received IED is refused', () => {
	const testCases: SclTest.TestCases<SectionRefusedTestCase> = {
		'an LNode bound to F created in B1 → refused on the LNode, F': {
			...FIXTURE,
			write: async (tx) => {
				await tx.addChild(
					{ tagName: 'Bay', id: 'b1' },
					{ tagName: 'LNode', attributes: BINDING_F_XCBR1 },
				)
			},
			key: 'LNODE_BINDING_FIXED',
			ied: 'F',
			record: { tagName: 'LNode' },
			unexpectedQueries: ['//default:Bay[@name="B1"]/default:LNode[@iedName="F"][2]'],
		},
		'the LNode bound to F deleted → refused on the LNode, F': {
			...FIXTURE,
			write: async (tx) => {
				await tx.delete({ tagName: 'LNode', id: 'lnode-f' })
			},
			key: 'LNODE_BINDING_FIXED',
			ied: 'F',
			record: { tagName: 'LNode', id: 'lnode-f' },
			expectedQueries: ['//default:LNode[@iedName="F"]/default:Text'],
		},
		"the LNode bound to X's XCBR1 rebound to S's CSWI2 → refused on the LNode, X": {
			...FIXTURE,
			write: async (tx) => {
				await tx.update({ tagName: 'LNode', id: 'lnode-x-uuid' }, { attributes: BINDING_S_CSWI2 })
			},
			key: 'LNODE_BINDING_FIXED',
			ied: 'X',
			record: { tagName: 'LNode', id: 'lnode-x-uuid' },
			expectedQueries: ['//default:LNode[@iedName="X"][@lnUuid="x-xcbr1-uuid"]'],
			unexpectedQueries: ['//default:LNode[@lnUuid="s-cswi2-uuid"]'],
		},
		"the LNode bound to no IED bound to X's XCBR1 → refused on the LNode, X": {
			...FIXTURE,
			write: async (tx) => {
				await tx.update({ tagName: 'LNode', id: 'lnode-none' }, { attributes: BINDING_X_XCBR1 })
			},
			key: 'LNODE_BINDING_FIXED',
			ied: 'X',
			record: { tagName: 'LNode', id: 'lnode-none' },
			expectedQueries: ['//default:LNode[@iedName="None"][@lnClass="PTRC"]'],
		},
		"the LNode bound to S's XCBR1 rebound to X's XCBR1 → refused on the LNode, X": {
			...FIXTURE,
			write: async (tx) => {
				await tx.update({ tagName: 'LNode', id: 'lnode-s' }, { attributes: BINDING_X_XCBR1 })
			},
			key: 'LNODE_BINDING_FIXED',
			ied: 'X',
			record: { tagName: 'LNode', id: 'lnode-s' },
			expectedQueries: ['//default:LNode[@iedName="S"][@lnUuid="s-xcbr1-uuid"]'],
		},
		'the desc of the LNode bound to F changed → refused on the LNode, F': {
			...FIXTURE,
			write: async (tx) => {
				await tx.update({ tagName: 'LNode', id: 'lnode-f' }, { attributes: { desc: 'renamed' } })
			},
			key: 'LNODE_BINDING_FIXED',
			ied: 'F',
			record: { tagName: 'LNode', id: 'lnode-f' },
			unexpectedQueries: ['//default:LNode[@desc="renamed"]'],
		},
		'the Text of the LNode bound to F changed → refused on the Text, F': {
			...FIXTURE,
			write: async (tx) => {
				await tx.update({ tagName: 'Text', id: 'lnode-f-text' }, { value: 'another breaker' })
			},
			key: 'LNODE_BINDING_FIXED',
			ied: 'F',
			record: { tagName: 'Text', id: 'lnode-f-text' },
			expectedQueries: ['//default:LNode[@iedName="F"]/default:Text[.="breaker of F"]'],
		},
		'the input of the LNode bound to F deleted → refused on the SourceRef, F': {
			...FIXTURE,
			write: async (tx) => {
				await tx.delete({ tagName: 'SourceRef', id: 'sr-f' })
			},
			key: 'LNODE_BINDING_FIXED',
			ied: 'F',
			record: { tagName: 'SourceRef', id: 'sr-f' },
			expectedQueries: ['//default:LNode[@iedName="F"]//v2019C1:SourceRef[@input="Trip"]'],
		},
		"the Text of the LNode bound to F moved to the LNode bound to S's XCBR1 → refused on the Text, F":
			{
				...FIXTURE,
				write: async (tx) => {
					await tx.move(
						{ tagName: 'Text', id: 'lnode-f-text' },
						{ parent: { tagName: 'LNode', id: 'lnode-s' } },
					)
				},
				key: 'LNODE_BINDING_FIXED',
				ied: 'F',
				record: { tagName: 'Text', id: 'lnode-f-text' },
				expectedQueries: ['//default:LNode[@iedName="F"]/default:Text[.="breaker of F"]'],
			},
		'B1 deleted, holding the LNodes bound to F and X → refused on the LNode bound to F': {
			...FIXTURE,
			write: async (tx) => {
				await tx.delete({ tagName: 'Bay', id: 'b1' })
			},
			key: 'LNODE_BINDING_FIXED',
			ied: 'F',
			record: { tagName: 'LNode', id: 'lnode-f' },
			expectedQueries: ['//default:Bay[@name="B1"]/default:LNode[@iedName="F"]'],
		},
	}

	runSclTestCases.withExport<SectionRefusedTestCase>({
		testCases,
		act: async ({ source, testCase }) => {
			const { write, key, ied, record } = testCase
			return await expectRefusedAs({ source, write, seen: { key, ied, record } })
		},
	})
})

// The LN links of this project's IEDs stay this project's to write, in any bay; an IED of this project holding the fix
// right (checked out) is not received: its LN links are written too.
describe('commit - an LN link to an IED of this project is written', () => {
	const testCases: SclTest.TestCases<WriteTestCase> = {
		"an LNode bound to S's CSWI2 created in B1, the LNode bound to S's XCBR1 deleted → committed": {
			...FIXTURE,
			write: async (tx) => {
				await tx.addChild(
					{ tagName: 'Bay', id: 'b1' },
					{ tagName: 'LNode', attributes: BINDING_S_CSWI2 },
				)
				await tx.delete({ tagName: 'LNode', id: 'lnode-s' })
			},
			expectedQueries: ['//default:LNode[@iedName="S"][@lnUuid="s-cswi2-uuid"]'],
			unexpectedQueries: ['//default:LNode[@lnUuid="s-xcbr1-uuid"]'],
		},
		"the LNode bound to no IED bound to S's CSWI2 → committed": {
			...FIXTURE,
			write: async (tx) => {
				await tx.update(
					{ tagName: 'LNode', id: 'lnode-none' },
					{ attributes: { ...BINDING_S_CSWI2, lnClass: 'CSWI' } },
				)
			},
			expectedQueries: ['//default:LNode[@iedName="S"][@lnUuid="s-cswi2-uuid"]'],
		},
		"the LNode bound to O's XCBR1 (O holds the fix right, no owner) rebound to O's PTRC1 → committed":
			{
				...FIXTURE,
				write: async (tx) => {
					await tx.update(
						{ tagName: 'LNode', id: 'lnode-o' },
						{ attributes: { lnClass: 'PTRC', lnUuid: 'o-ptrc1-uuid' } },
					)
				},
				expectedQueries: ['//default:LNode[@iedName="O"][@lnUuid="o-ptrc1-uuid"]'],
			},
		"B1's desc changed (the bay holds LNodes bound to F and X) → committed": {
			...FIXTURE,
			write: async (tx) => {
				await tx.update({ tagName: 'Bay', id: 'b1' }, { attributes: { desc: 'feeder' } })
			},
			expectedQueries: ['//default:Bay[@name="B1"][@desc="feeder"]'],
		},
	}

	runSclTestCases.withExport<WriteTestCase>({ testCases, act: expectCommitted })
})
