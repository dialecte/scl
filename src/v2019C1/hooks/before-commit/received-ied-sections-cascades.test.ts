import { expectCommitted } from './__tests__/received-dataflow-ieds-test-steps'
import receivedIedsInSubstationAndCommunication from './fixtures/received-ieds-in-substation-and-communication.xml?raw'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import { collectDeleteCascade } from '@/v2019C1/hooks/before-delete/orphaned-refs'
import { runSclTestCases } from '@/v2019C1/test'

import type { WriteTestCase } from './__tests__/received-dataflow-ieds-test-steps.types'
import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

const FIXTURE = { sourceXml: receivedIedsInSubstationAndCommunication }

// received-ieds-in-substation-and-communication.xml: this project is "OWN"; F (fix) and X (dataflow) are received from
// the project "OTHER". A received IED deleted whole is no longer guarded: its LNodes are released and its ConnectedAP
// removed, as for any IED.
describe('commit - a received IED deleted whole takes its LN links and addresses with it', () => {
	const testCases: SclTest.TestCases<WriteTestCase> = {
		'F deleted → committed, the LNode bound to F released, its ConnectedAP removed': {
			...FIXTURE,
			write: async (tx) => {
				await tx.delete({ tagName: 'IED', id: 'ied-f' })
			},
			expectedQueries: ['//default:Bay[@name="B1"]/default:LNode[@lnClass="XCBR"]/default:Text'],
			unexpectedQueries: [
				'//default:IED[@name="F"]',
				'//default:LNode[@iedName="F"]',
				'//default:LNode[@lnUuid="f-xcbr1-uuid"]',
				'//default:ConnectedAP[@iedName="F"]',
			],
		},
	}

	runSclTestCases.withExport<WriteTestCase>({ testCases, act: expectCommitted })
})

// The input of the LNode bound to F names lnode-s2 as its source. Deleting lnode-s2 (this project's) would clear that
// input: the delete's cascade keeps it as it is and lists it, the commit goes through.
describe("commit - a delete's cascade keeps the LN links of a received IED as they are", () => {
	const testCases: SclTest.TestCases<WriteTestCase> = {
		"the LNode bound to S's PTRC1 deleted → committed, the input of the LNode bound to F kept and listed":
			{
				...FIXTURE,
				allowInvalidOutput: {
					reason:
						"the input of F's LN link is the other project's: kept as it is, naming the LNode this project deleted, and listed",
					violations: [{ check: 'references', code: 'dangling' }],
				},
				write: async (tx) => {
					await tx.delete({ tagName: 'LNode', id: 'lnode-s2' })
				},
				expectedQueries: [
					'//default:LNode[@iedName="F"]//v2019C1:SourceRef[@sourceLNodeUuid="lnode-s2-uuid"][@sourceDoName="Tr"]',
				],
				unexpectedQueries: ['//default:LNode[@lnUuid="s-ptrc1-uuid"]'],
			},
	}

	runSclTestCases.withExport<WriteTestCase>({
		testCases,
		act: async (params) => {
			const { source } = params
			const [lnode] = await source.query.getRecords<Scl.ElementsOf>([
				{ tagName: 'LNode', id: 'lnode-s2' },
			])
			if (!lnode) throw new Error('lnode-s2 is in the fixture')
			const cascade = await collectDeleteCascade(source.query, {
				roots: [lnode],
				emptiesContainers: true,
			})
			expect(
				cascade.fixedKept.map((kept) => `${kept.record.id} in IED ${kept.ied.name} ${kept.effect}`),
			).toEqual(['sr-f in IED F cleared'])
			return await expectCommitted(params)
		},
	})
})

// The preview collecting refusals lists every refused LN link and address of a received IED, each record once.
describe('tx.cleanUp.commitPrune - collecting, the LN links and addresses of received IEDs written are listed', () => {
	const testCases: SclTest.TestCases<WriteTestCase> = {
		"an LNode bound to F created, X's IP changed twice → both listed, each once": {
			...FIXTURE,
			write: async (tx) => {
				await tx.addChild(
					{ tagName: 'Bay', id: 'b1' },
					{
						tagName: 'LNode',
						attributes: {
							iedName: 'F',
							ldInst: 'LD0',
							prefix: '',
							lnClass: 'XCBR',
							lnInst: '1',
							lnUuid: 'f-xcbr1-uuid',
						},
					},
				)
				await tx.update({ tagName: 'P', id: 'p-x-ip' }, { value: '10.0.0.9' })
				await tx.update({ tagName: 'P', id: 'p-x-ip' }, { value: '10.0.0.8' })
			},
		},
	}

	async function act({ source, testCase }: SclTest.ActParams<WriteTestCase>): Promise<void> {
		let listed: unknown[] = []
		let key: string | undefined
		try {
			await source.transaction(async function preview(tx) {
				await testCase.write(tx)
				const { refusals } = await tx.cleanUp.commitPrune({ collect: true })
				listed = refusals.map((refusal) => [refusal.key, refusal.meta])
			})
		} catch (error) {
			key = toDialecteError(error)?.key
		}
		expect(key).toBe('LNODE_BINDING_FIXED')
		expect(listed).toEqual([
			[
				'LNODE_BINDING_FIXED',
				{
					ied: { tagName: 'IED', id: 'ied-f', name: 'F' },
					record: { tagName: 'LNode', id: expect.any(String) },
					status: 'created',
				},
			],
			[
				'RECEIVED_IED_ADDRESS_WRITTEN',
				{
					ied: { tagName: 'IED', id: 'ied-x', name: 'X' },
					record: { tagName: 'P', id: 'p-x-ip' },
					status: 'updated',
				},
			],
		])
	}

	runSclTestCases.withoutExport({ testCases, act })
})
