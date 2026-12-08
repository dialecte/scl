import { planCommit } from './before-commit'
import atTheBound from './fixtures/subscription-bookkeeping-param-rev-at-the-bound.xml?raw'
import fixSubscriber from './fixtures/subscription-bookkeeping-param-rev-fix-subscriber.xml?raw'
import noRevision from './fixtures/subscription-bookkeeping-param-rev-no-revision.xml?raw'
import one from './fixtures/subscription-bookkeeping-param-rev-one.xml?raw'
import plateDoiEdited from './fixtures/subscription-bookkeeping-param-rev-plate-doi-edited.xml?raw'
import receivedCreatedPlates from './fixtures/subscription-bookkeeping-param-rev-received-created-plates.xml?raw'
import receivedDataflowIed from './fixtures/subscription-bookkeeping-param-rev-received-dataflow-ied.xml?raw'
import twoSupervisions from './fixtures/subscription-bookkeeping-param-rev-two-supervisions.xml?raw'
import typeOnly from './fixtures/subscription-bookkeeping-param-rev-type-only.xml?raw'

import { describe, expect } from 'vitest'

import { unsubscribe } from '@/v2019C1/extensions/dataflow/transaction/unsubscribe'
import { runSclTestCases } from '@/v2019C1/test'

import type { WriteTestCase } from './__tests__/received-dataflow-ieds-test-steps.types'
import type { CommitPrune } from '@/v2019C1/extensions/clean-up/transaction/commit-prune.types'
import type { SclTest } from '@/v2019C1/test'

function LGOS_REVISION(inst: string, value: string): string {
	return `//default:IED[@name="S"]//default:LN[@lnClass="LGOS"][@inst="${inst}"]/default:DOI[@name="NamPlt"]//default:Val[.="${value}"]`
}
function LN0_REVISION(value: string): string {
	return `//default:IED[@name="S"]//default:LN0/default:DOI[@name="NamPlt"]//default:Val[.="${value}"]`
}
async function NO_SETUP(): Promise<void> {}
const ANY_SUPERVISION_VALUE = '//default:IED//default:DAI[@name="setSrcRef"]/default:Val'

// The commit that clears a supervision outside `unsubscribe` raises the paramRev of its logical node and of the LN0 of
// its logical device by 10000, once per device, as `unsubscribe` does.
describe('commit - a supervision cleared by the commit raises the paramRev of its logical node and of its LN0', () => {
	const testCases: SclTest.TestCases<WriteTestCase> = {
		// S supervises gcb of P with LGOS1 and LLN0 holding paramRev 1 in the instances.
		'the last input of S on gcb deleted → the supervision is cleared, LGOS1 and LLN0 raised to 10001':
			{
				sourceXml: one,
				write: async (tx) => {
					await tx.delete({ tagName: 'ExtRef', id: 'ext-1' })
				},
				expectedQueries: [LGOS_REVISION('1', '10001'), LN0_REVISION('10001')],
				unexpectedQueries: [ANY_SUPERVISION_VALUE],
			},
		// S supervises gcb of P with LGOS1 and LLN0 holding paramRev 1 in the instances.
		'gcb deleted with its subscriber S supervising it → the supervision is cleared, LGOS1 and LLN0 raised to 10001':
			{
				sourceXml: one,
				write: async (tx) => {
					await tx.delete({ tagName: 'GSEControl', id: 'gcb' })
				},
				expectedQueries: [LGOS_REVISION('1', '10001'), LN0_REVISION('10001')],
				unexpectedQueries: [ANY_SUPERVISION_VALUE],
			},
		// S supervises gcb of P with LGOS1 and LLN0 holding paramRev 1 in the instances.
		'the input of S rebound from gcb to gcb2 → the supervision of gcb is cleared, LGOS1 and LLN0 raised to 10001':
			{
				sourceXml: one,
				write: async (tx) => {
					await tx.update({ tagName: 'ExtRef', id: 'ext-1' }, { attributes: { srcCBName: 'gcb2' } })
				},
				expectedQueries: [LGOS_REVISION('1', '10001'), LN0_REVISION('10001')],
				unexpectedQueries: [ANY_SUPERVISION_VALUE],
			},
		// S supervises gcb with LGOS1 and LGOS2, both in one logical device with one LLN0.
		'two supervisions of one logical device cleared together → both LGOS raised to 10001, the LLN0 once to 10001':
			{
				sourceXml: twoSupervisions,
				write: async (tx) => {
					await tx.delete({ tagName: 'ExtRef', id: 'ext-1' })
					await tx.delete({ tagName: 'ExtRef', id: 'ext-2' })
				},
				expectedQueries: [
					LGOS_REVISION('1', '10001'),
					LGOS_REVISION('2', '10001'),
					LN0_REVISION('10001'),
				],
				unexpectedQueries: [ANY_SUPERVISION_VALUE],
			},
		// the revision 5 sits only in the type of the logical nodes, no name plate in the instances.
		'the revision only in the type of the logical nodes (5) → the name plates are created with 10005':
			{
				sourceXml: typeOnly,
				write: async (tx) => {
					await tx.delete({ tagName: 'ExtRef', id: 'ext-1' })
				},
				expectedQueries: [LGOS_REVISION('1', '10005'), LN0_REVISION('10005')],
				unexpectedQueries: [ANY_SUPERVISION_VALUE],
			},
		// S supervises gcb of P with LGOS1 and LLN0 holding paramRev 1 in the instances.
		'unsubscribe of the input in the same transaction → raised once by the verb, not again by the commit':
			{
				sourceXml: one,
				write: async (tx) => {
					await unsubscribe(tx, { extRefs: [{ tagName: 'ExtRef', id: 'ext-1' }] })
				},
				expectedQueries: [LGOS_REVISION('1', '10001'), LN0_REVISION('10001')],
				unexpectedQueries: [ANY_SUPERVISION_VALUE],
			},
		// S supervises gcb of P with LGOS1 and LLN0 holding paramRev 1 in the instances.
		'the transaction wrote the paramRev of LLN0 itself (50000) → the commit raises LGOS1 only, LLN0 stays 50000':
			{
				sourceXml: one,
				write: async (tx) => {
					await tx.update({ tagName: 'Val', id: 'val-ln0-rev' }, { value: '50000' })
					await tx.delete({ tagName: 'ExtRef', id: 'ext-1' })
				},
				expectedQueries: [LGOS_REVISION('1', '10001'), LN0_REVISION('50000')],
				unexpectedQueries: [ANY_SUPERVISION_VALUE],
			},
		// S is a fix subscriber (its IED is received) supervising gcb of this project.
		'a fix subscriber whose publisher control block is deleted → its supervision is kept, nothing raised':
			{
				sourceXml: fixSubscriber,
				allowInvalidOutput: {
					reason: 'the fixed subscriber keeps its input reference to the deleted control block',
					violations: [{ check: 'references', code: 'dangling' }],
				},
				write: async (tx) => {
					await tx.delete({ tagName: 'GSEControl', id: 'gcb' })
				},
				expectedQueries: [
					LGOS_REVISION('1', '1'),
					LN0_REVISION('1'),
					'//default:IED[@name="S"]//default:DAI[@name="setSrcRef"]/default:Val[.="PLD0/LLN0.gcb"]',
				],
			},
		// the data object of the name plate of the LLN0 of S has the id doi-ln0-s.
		'the transaction edits the name plate data object of LLN0 and ends the last input on gcb → LGOS1 and LLN0 are both raised to 10001':
			{
				sourceXml: plateDoiEdited,
				write: async (tx) => {
					await tx.update({ tagName: 'DOI', id: 'doi-ln0-s' }, { attributes: { desc: 'edited' } })
					await tx.delete({ tagName: 'ExtRef', id: 'ext-1' })
				},
				expectedQueries: [LGOS_REVISION('1', '10001'), LN0_REVISION('10001')],
				unexpectedQueries: [ANY_SUPERVISION_VALUE],
			},
		// the data object of the name plate of the LLN0 of S has the id doi-ln0-s.
		'the transaction deletes the name plate data object of LLN0 and ends the last input on gcb → LGOS1 raised to 10001, the LLN0 name plate stays deleted':
			{
				sourceXml: plateDoiEdited,
				write: async (tx) => {
					await tx.delete({ tagName: 'DOI', id: 'doi-ln0-s' })
					await tx.delete({ tagName: 'ExtRef', id: 'ext-1' })
				},
				expectedQueries: [LGOS_REVISION('1', '10001')],
				unexpectedQueries: [
					ANY_SUPERVISION_VALUE,
					'//default:IED[@name="S"]//default:LN0/default:DOI[@name="NamPlt"]',
				],
			},
		// X is received for dataflow: its LLN0 has no name plate (type revision 5), its LGOS1 has the data object only.
		'a received dataflow IED X whose name plates are created (LLN0 from the type, LGOS1 without the attribute) → both raised to 10005, committed':
			{
				sourceXml: receivedCreatedPlates,
				write: async (tx) => {
					await tx.delete({ tagName: 'ExtRef', id: 'ext-1' })
				},
				expectedQueries: [
					'//default:IED[@name="X"]//default:LN[@lnClass="LGOS"]/default:DOI[@name="NamPlt"]/default:DAI[@name="paramRev"]/default:Val[.="10005"]',
					'//default:IED[@name="X"]//default:LN0/default:DOI[@name="NamPlt"]/default:DAI[@name="paramRev"]/default:Val[.="10005"]',
				],
				unexpectedQueries: [ANY_SUPERVISION_VALUE],
			},
		// X is a received dataflow IED whose input names gcb of S, this project.
		'a received dataflow IED X ends its input on gcb of S (this project) → the supervision is cleared, X raised to 10001, committed':
			{
				sourceXml: receivedDataflowIed,
				write: async (tx) => {
					await tx.delete({ tagName: 'ExtRef', id: 'ext-1' })
				},
				expectedQueries: [
					'//default:IED[@name="X"]//default:LN[@lnClass="LGOS"]/default:DOI[@name="NamPlt"]//default:Val[.="10001"]',
					'//default:IED[@name="X"]//default:LN0/default:DOI[@name="NamPlt"]//default:Val[.="10001"]',
				],
				unexpectedQueries: [ANY_SUPERVISION_VALUE],
			},
		// no paramRev in the instances nor in the types.
		'no paramRev in the instances nor in the type → the supervision is cleared, no name plate is created':
			{
				sourceXml: noRevision,
				write: async (tx) => {
					await tx.delete({ tagName: 'ExtRef', id: 'ext-1' })
				},
				expectedQueries: ['//default:IED[@name="S"]//default:LN[@lnClass="LGOS"]'],
				unexpectedQueries: [
					ANY_SUPERVISION_VALUE,
					'//default:IED[@name="S"]//default:LN[@lnClass="LGOS"][default:DOI[@name="NamPlt"]]',
				],
			},
		// the paramRev of LGOS1 is 2147483647, that of LLN0 is below the bound.
		'the paramRev of LGOS1 at the INT32 maximum → the supervision is cleared, that revision is not raised, LLN0 raised to 10001':
			{
				sourceXml: atTheBound,
				write: async (tx) => {
					await tx.delete({ tagName: 'ExtRef', id: 'ext-1' })
				},
				expectedQueries: [LGOS_REVISION('1', '2147483647'), LN0_REVISION('10001')],
				unexpectedQueries: [ANY_SUPERVISION_VALUE],
			},
	}

	runSclTestCases.withExport<WriteTestCase>({
		testCases,
		act: async ({ source, testCase }) => {
			await source.transaction(testCase.write)
			return { assertOn: 'source' }
		},
	})
})

// What the commit cannot raise is listed in its report, never thrown.
describe('commit - a paramRev the commit cannot raise is listed in the commit report', () => {
	type ListedCase = SclTest.BaseXmlTestCase & {
		/** A transaction committed first, to leave the project the case starts from. */
		setup: WriteTestCase['write']
		write: WriteTestCase['write']
		listed: CommitPrune['paramRevsNotRaised']
	}
	const testCases: SclTest.TestCases<ListedCase> = {
		// the paramRev of LGOS1 is 2147483647, that of LLN0 is below the bound.
		'the paramRev of LGOS1 at the INT32 maximum, its supervision cleared → listed as overflow with the Val and the value':
			{
				sourceXml: atTheBound,
				setup: NO_SETUP,
				write: async (tx) => {
					await tx.delete({ tagName: 'ExtRef', id: 'ext-1' })
				},
				listed: [
					{
						logicalNode: { tagName: 'LN', id: 'lgos1' },
						val: { tagName: 'Val', id: 'val-lgos1-rev' },
						value: '2147483647',
						refusal: 'overflow',
					},
				],
			},
		// S supervises gcb of P with LGOS1 and LLN0 holding paramRev 1 in the instances.
		'the paramRev of LGOS1 no INT32 (1.5), its supervision cleared → listed as invalid with the Val and the value':
			{
				sourceXml: one,
				setup: async (tx) => {
					await tx.update({ tagName: 'Val', id: 'val-lgos1-rev' }, { value: '1.5' })
				},
				write: async (tx) => {
					await tx.delete({ tagName: 'ExtRef', id: 'ext-1' })
				},
				listed: [
					{
						logicalNode: { tagName: 'LN', id: 'lgos1' },
						val: { tagName: 'Val', id: 'val-lgos1-rev' },
						value: '1.5',
						refusal: 'invalid',
					},
				],
			},
		// S supervises gcb of P with LGOS1 and LLN0 holding paramRev 1 in the instances.
		'every paramRev raised → the report lists none': {
			sourceXml: one,
			setup: NO_SETUP,
			write: async (tx) => {
				await tx.delete({ tagName: 'ExtRef', id: 'ext-1' })
			},
			listed: undefined,
		},
	}

	runSclTestCases.withoutExport<ListedCase>({
		testCases,
		act: async ({ source, testCase }) => {
			await source.transaction(testCase.setup)
			let preview: CommitPrune | undefined
			const prepared = await source.prepare(async function writeThenPreview(tx) {
				await testCase.write(tx)
				preview = await tx.cleanUp.commitPrune()
			})
			prepared.discard()
			expect(preview?.paramRevsNotRaised).toEqual(testCase.listed)
		},
	})
})

// What the step stages: a revision is written once, and what a write of the transaction left is not written again.
describe('commit - the supervision bookkeeping stages each paramRev once', () => {
	type StagedCase = SclTest.BaseXmlTestCase & {
		write: WriteTestCase['write']
		/** The `Val` writes of the step, as `id value`, sorted. */
		staged: string[]
	}
	const testCases: SclTest.TestCases<StagedCase> = {
		// S supervises gcb with LGOS1 and LGOS2, both in one logical device with one LLN0.
		'two supervisions of one logical device cleared together → one write for each LGOS and one for the LLN0':
			{
				sourceXml: twoSupervisions,
				write: async (tx) => {
					await tx.delete({ tagName: 'ExtRef', id: 'ext-1' })
					await tx.delete({ tagName: 'ExtRef', id: 'ext-2' })
				},
				staged: ['val-lgos1-rev 10001', 'val-lgos2-rev 10001', 'val-ln0-rev 10001'],
			},
		// S supervises gcb with LGOS1 and LGOS2, both in one logical device with one LLN0.
		'unsubscribe of the input on gcb, the input on gcb2 deleted → the verb wrote LGOS1 and the LLN0, the step writes LGOS2 only':
			{
				sourceXml: twoSupervisions,
				write: async (tx) => {
					await unsubscribe(tx, { extRefs: [{ tagName: 'ExtRef', id: 'ext-1' }] })
					await tx.delete({ tagName: 'ExtRef', id: 'ext-2' })
				},
				staged: ['val-lgos2-rev 10001'],
			},
	}

	runSclTestCases.withoutExport<StagedCase>({
		testCases,
		act: async ({ source, testCase }) => {
			let staged: string[] = []
			const prepared = await source.prepare(async function writeThenPlan(tx) {
				await testCase.write(tx)
				const planned = await planCommit({ operations: tx.getStagedOperations(), query: tx })
				staged = (planned.stagedBy.get('subscriptionBookkeeping') ?? []).flatMap((operation) =>
					operation.status === 'updated' && operation.newRecord.tagName === 'Val'
						? [`${operation.newRecord.id} ${operation.newRecord.value}`]
						: [],
				)
			})
			prepared.discard()
			expect(staged.toSorted()).toEqual(testCase.staged)
		},
	})
})
