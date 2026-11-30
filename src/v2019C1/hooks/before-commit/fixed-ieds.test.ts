import breakerSubscribedByAFullAndAFixIed from '../before-delete/fixtures/breaker-subscribed-by-a-full-and-a-fix-ied.xml?raw'
import fixIedInputNamingALogicalNodeToCreate from './fixtures/fix-ied-input-naming-a-logical-node-to-create.xml?raw'
import objectReferenceValuesReadByAFixIed from './fixtures/object-reference-values-read-by-a-fix-ied.xml?raw'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

/** A write of the transaction, before its commit. */
type Write = (tx: Scl.Transaction) => Promise<void>

/** A refusal as the commit throws it: its key and what it names. */
type Refused = { key: string | undefined; meta: unknown }

// breaker-subscribed-by-a-full-and-a-fix-ied.xml: IED7 publishes its breaker; IED8 (full right) and IED9 (engRight fix,
// another project's) subscribe to it, control it and take their keys from IED7's AP1.
//
// An IED with the fix engineering right is never written: a transaction writing inside one refuses its commit
// (IED_FIXED_WRITTEN), nothing written, naming the IED and the first record written there.
describe('commit - a write inside an IED with the fix engineering right refuses the commit', () => {
	type TestCase = SclTest.BaseXmlTestCase & { write: Write; refused: Refused }

	const testCases: SclTest.TestCases<TestCase> = {
		"the fix IED9's input deleted → refused, the input still there": {
			sourceXml: breakerSubscribedByAFullAndAFixIed,
			write: async (tx) => {
				await tx.delete({ tagName: 'ExtRef', id: 'ext9' })
			},
			refused: {
				key: 'IED_FIXED_WRITTEN',
				meta: {
					ied: { tagName: 'IED', id: 'ied9', name: 'IED9' },
					record: { tagName: 'ExtRef', id: 'ext9' },
					status: 'deleted',
				},
			},
			expectedQueries: ['//default:IED[@name="IED9"]//default:ExtRef[@intAddr="posStVal"]'],
		},
		"the fix IED9's own description written → refused, IED9 without a description": {
			sourceXml: breakerSubscribedByAFullAndAFixIed,
			write: async (tx) => {
				await tx.update({ tagName: 'IED', id: 'ied9' }, { attributes: { desc: 'edited here' } })
			},
			refused: {
				key: 'IED_FIXED_WRITTEN',
				meta: {
					ied: { tagName: 'IED', id: 'ied9', name: 'IED9' },
					record: { tagName: 'IED', id: 'ied9' },
					status: 'updated',
				},
			},
			unexpectedQueries: ['//default:IED[@name="IED9"][@desc]'],
		},
		"a logical node added in the fix IED9's LD1 → refused, LD1 without it": {
			sourceXml: breakerSubscribedByAFullAndAFixIed,
			write: async (tx) => {
				await tx.addChild(
					{ tagName: 'LDevice', id: 'ld9' },
					{ tagName: 'LN', attributes: { lnClass: 'PTRC', inst: '2', lnType: 'PTRC_T' } },
				)
			},
			refused: { key: 'IED_FIXED_WRITTEN', meta: expect.objectContaining({ status: 'created' }) },
			unexpectedQueries: ['//default:IED[@name="IED9"]//default:LN[@lnClass="PTRC"][@inst="2"]'],
		},
	}

	async function act({
		testCase,
		source,
	}: SclTest.ActParams<TestCase>): Promise<SclTest.ActResult> {
		let refused: Refused | undefined
		try {
			await source.transaction(testCase.write)
		} catch (error) {
			const dialecteError = toDialecteError(error)
			refused = { key: dialecteError?.key, meta: dialecteError?.meta }
		}
		expect(refused).toEqual(testCase.refused)
		return { assertOn: 'source' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// The right itself is no write the rule blocks: a transaction taking an IED out of the fix right (the check-in of its
// owner project) or into it (the check-out freeze) commits with what it writes there; deleting a fix IED whole too.
describe('commit - the engineering right changed, or the fix IED deleted whole, commits', () => {
	type TestCase = SclTest.BaseXmlTestCase & { write: Write }

	const testCases: SclTest.TestCases<TestCase> = {
		"the fix IED9 set to full and its input's description written → committed": {
			sourceXml: breakerSubscribedByAFullAndAFixIed,
			write: async (tx) => {
				await tx.update({ tagName: 'IED', id: 'ied9' }, { attributes: { engRight: 'full' } })
				await tx.update({ tagName: 'ExtRef', id: 'ext9' }, { attributes: { desc: 'checked in' } })
			},
			expectedQueries: [
				'//default:IED[@name="IED9"][@engRight="full"]//default:ExtRef[@desc="checked in"]',
			],
		},
		"the full IED8 set to fix and its input's description written → committed": {
			sourceXml: breakerSubscribedByAFullAndAFixIed,
			write: async (tx) => {
				await tx.update({ tagName: 'ExtRef', id: 'ext8' }, { attributes: { desc: 'checked out' } })
				await tx.update({ tagName: 'IED', id: 'ied8' }, { attributes: { engRight: 'fix' } })
			},
			expectedQueries: [
				'//default:IED[@name="IED8"][@engRight="fix"]//default:ExtRef[@desc="checked out"]',
			],
		},
		'the fix IED9 deleted whole → committed': {
			sourceXml: breakerSubscribedByAFullAndAFixIed,
			write: async (tx) => {
				await tx.delete({ tagName: 'IED', id: 'ied9' })
			},
			unexpectedQueries: ['//default:IED[@name="IED9"]'],
		},
	}

	async function act({
		testCase,
		source,
	}: SclTest.ActParams<TestCase>): Promise<SclTest.ActResult> {
		await source.transaction(testCase.write)
		return { assertOn: 'source' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// The preview collecting refusals lists the write inside the fix IED instead of throwing it.
describe('tx.cleanUp.commitPrune - collecting, a write inside a fix IED is listed', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		"the fix IED9's input deleted → listed IED_FIXED_WRITTEN": {
			sourceXml: breakerSubscribedByAFullAndAFixIed,
		},
	}

	async function act({ source }: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<void> {
		const refusals = await previewThenCommit({
			source,
			refused: true,
			write: async (tx) => {
				await tx.delete({ tagName: 'ExtRef', id: 'ext9' })
			},
			read: async (tx) => (await tx.cleanUp.commitPrune({ collect: true })).refusals,
		})
		expect(refusals.map((refusal) => [refusal.key, refusal.meta])).toEqual([
			[
				'IED_FIXED_WRITTEN',
				{
					ied: { tagName: 'IED', id: 'ied9', name: 'IED9' },
					record: { tagName: 'ExtRef', id: 'ext9' },
					status: 'deleted',
				},
			],
		])
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// What a commit step would write inside a fix IED is left out and listed (`fixedKept`, with the step): the object
// reference values following a rename, the names given to a reference naming a created target by its uuid. The rest of
// the commit is written.
describe('commit - a step writing inside a fix IED is left out and listed', () => {
	type TestCase = SclTest.BaseXmlTestCase & { write: Write; kept: string[] }

	const testCases: SclTest.TestCases<TestCase> = {
		"P1 renamed P9, the fix S1's values naming P1 → S1's values unchanged and listed, P1's own followed":
			{
				sourceXml: objectReferenceValuesReadByAFixIed,
				write: async (tx) => {
					await tx.update({ tagName: 'IED', id: 'ied-p1' }, { attributes: { name: 'P9' } })
				},
				kept: [
					'objectReferenceValues Val val-s1-gocb in IED S1 updated',
					'objectReferenceValues Val val-s1-xcbr in IED S1 updated',
				],
				expectedQueries: [
					'//default:IED[@name="P9"]',
					'//default:Val[.="P1LD0/Q0XCBR1.Pos.stVal"]',
					'//default:Val[.="P1LD0/LLN0.gcb1"]',
				],
			},
		"a logical node created in P2 that the fix P1's input names by its uuid → the input's names unchanged and listed":
			{
				sourceXml: fixIedInputNamingALogicalNodeToCreate,
				write: async (tx) => {
					await tx.addChild(
						{ tagName: 'LDevice', id: 'p2-ld' },
						{
							tagName: 'LN',
							attributes: { lnClass: 'XCBR', inst: '1', lnType: 'XCBR_T', uuid: 'new-ln-uuid' },
						},
					)
				},
				kept: ['tupleNames ExtRef ext-b in IED P1 updated'],
				expectedQueries: ['//default:IED[@name="P2"]//default:LN[@lnClass="XCBR"]'],
				unexpectedQueries: ['//default:ExtRef[@intAddr="Pos"][@iedName or @lnClass or @ldInst]'],
			},
	}

	async function act({
		testCase,
		source,
	}: SclTest.ActParams<TestCase>): Promise<SclTest.ActResult> {
		const kept = await previewThenCommit({
			source,
			write: testCase.write,
			read: async (tx) => (await tx.cleanUp.commitPrune()).fixedKept.map(describeKept),
		})
		expect(kept).toEqual(testCase.kept)
		return { assertOn: 'source' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// The hooks leave a fix IED's references as they are without a list of their own: the preview lists what a rename left.
describe('tx.cleanUp.commitPrune - the references a rename left in a fix IED are listed', () => {
	type TestCase = SclTest.BaseXmlTestCase & { write: Write; kept: string[] }

	const testCases: SclTest.TestCases<TestCase> = {
		"IED7's breaker renamed XCBR2 → the fix IED9's input and control listed": {
			sourceXml: breakerSubscribedByAFullAndAFixIed,
			allowInvalidOutput: {
				reason:
					'an IED with the fix engineering right is never written: its references keep the former names',
				violations: [{ check: 'references', code: 'path' }],
			},
			write: async (tx) => {
				await tx.update({ tagName: 'LN', id: 'xcbr7' }, { attributes: { inst: '2' } })
			},
			kept: ['renames ExtCtrl ctl9 in IED IED9 updated', 'renames ExtRef ext9 in IED IED9 updated'],
		},
	}

	async function act({ testCase, source }: SclTest.ActParams<TestCase>): Promise<void> {
		const kept = await previewThenCommit({
			source,
			write: testCase.write,
			read: async (tx) => (await tx.cleanUp.commitPrune()).fixedKept.map(describeKept),
		})
		expect(kept).toEqual(testCase.kept)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

/**
 * What a preview read after the writes gives; the transaction is then committed. With `refused`, the commit must
 * refuse a write inside a fix IED (the collecting preview lists that refusal); without, it must commit.
 */
async function previewThenCommit<Result>(params: {
	source: SclTest.ActParams<SclTest.BaseXmlTestCase>['source']
	write: Write
	read: (tx: Scl.Transaction) => Promise<Result>
	refused?: boolean
}): Promise<Result> {
	const { source, write, read, refused = false } = params
	let result: Result | undefined
	let refusal: string | undefined
	try {
		await source.transaction(async function preview(tx) {
			await write(tx)
			result = await read(tx)
		})
	} catch (error) {
		refusal = toDialecteError(error)?.key
		if (refusal !== 'IED_FIXED_WRITTEN') throw error
	}
	expect(refusal).toBe(refused ? 'IED_FIXED_WRITTEN' : undefined)
	return result as Result
}

/** `<step> <tag> <id> in IED <name> <status>`. */
function describeKept(kept: {
	step: string
	record: { tagName: string; id: string }
	ied: { name?: string }
	status: string
}): string {
	return `${kept.step} ${kept.record.tagName} ${kept.record.id} in IED ${kept.ied.name} ${kept.status}`
}
