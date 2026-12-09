import { actSteps, addNamesOnlyAddress } from './__tests__/control-block-address-test-steps'
import accessPointNamedByAFixIed from './fixtures/access-point-named-by-a-fix-ied.xml?raw'
import accessPointNamedByThreeSubscribers from './fixtures/access-point-named-by-three-subscribers.xml?raw'
import accessPointNamesOnlyConnectedAp from './fixtures/access-point-names-only-connected-ap.xml?raw'
import controlBlocksAndTheirAddresses from './fixtures/control-blocks-and-their-addresses.xml?raw'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'
import { expectExportedQueries } from '@/v2019C1/test/expect-exported-queries'

import type { ControlBlockAddressTestCase } from './__tests__/control-block-address-test-steps.types'
import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

/** The act of the rename cases: the steps, what the commit preview lists, then the cases' queries on the committed document. */
async function act(
	params: SclTest.ActParams<ControlBlockAddressTestCase>,
): Promise<SclTest.ActResult> {
	const result = await actSteps(params)
	await expectExportedQueries({ act: params })
	return result
}

/** A names-only GSE of LD0 gcb3 under P1's AP1 connection. */
async function namesOnlyGse(tx: Scl.Transaction): Promise<void> {
	await addNamesOnlyAddress({
		tx,
		connectedAp: 'p1-ap1-connected',
		tagName: 'GSE',
		ldInst: 'LD0',
		cbName: 'gcb3',
	})
}

// The commit's preview judges each reference as it was at the rename: one a later rename followed still sits on the
// name the earlier rename left, and is listed for it; one that did not name the renamed element then is none it left.
describe('the commit preview judges each reference as it was at the rename', () => {
	/** The IEDName the first transaction of a case creates, kept for the step after it. */
	const created: { iedName?: Scl.Ref<'IEDName'> } = {}

	const testCases: SclTest.TestCases<ControlBlockAddressTestCase> = {
		// access-point-names-only-connected-ap.xml: P1 holds AP1 and AP2; a first transaction adds a ConnectedAP naming P1 AP1 by names
		'S1: AP1 renamed AP2 while AP2 holds it, AP2 renamed AP5, then P1 renamed P9 (the ConnectedAP follows to P9) -> the ConnectedAP is listed for its apName, access-point-name-shared':
			{
				sourceXml: accessPointNamesOnlyConnectedAp,
				allowIncoherentReferences: 'the ConnectedAP names AP1, which P9 holds no more',
				steps: [
					async (tx) => {
						await tx.addChild(
							{ tagName: 'SubNetwork', id: 'w1' },
							{ tagName: 'ConnectedAP', attributes: { iedName: 'P1', apName: 'AP1' } },
						)
					},
					async (tx) => {
						await tx.update(
							{ tagName: 'AccessPoint', id: 'p1-ap1' },
							{ attributes: { name: 'AP2' } },
						)
						await tx.update(
							{ tagName: 'AccessPoint', id: 'p1-ap2' },
							{ attributes: { name: 'AP5' } },
						)
						await tx.update({ tagName: 'IED', id: 'p1' }, { attributes: { name: 'P9' } })
					},
				],
				notFollowed: ['ConnectedAP apName AP1 access-point-name-shared'],
				expectedQueries: ['//default:ConnectedAP[@iedName="P9"][@apName="AP1"]'],
			},
		// control-blocks-and-their-addresses.xml: LD0 holds gcb1 and gcb3; a first transaction adds a GSE naming LD0 gcb3 by names
		'S2: gcb3 renamed gcb1 while gcb1 holds it, that gcb1 renamed gcb3, LD0 renamed LD5 (the GSE follows to LD5), that block renamed gcb7 -> the GSE is listed for its cbName, control-block-name-shared':
			{
				sourceXml: controlBlocksAndTheirAddresses,
				allowIncoherentReferences: 'the GSE names gcb3, which no GSEControl of LD5 holds',
				steps: [
					namesOnlyGse,
					async (tx) => {
						await tx.update(
							{ tagName: 'GSEControl', id: 'p1-ld0-gcb3' },
							{ attributes: { name: 'gcb1' } },
						)
						await tx.update(
							{ tagName: 'GSEControl', id: 'p1-ld0-gcb1' },
							{ attributes: { name: 'gcb3' } },
						)
						await tx.update({ tagName: 'LDevice', id: 'p1-ld0' }, { attributes: { inst: 'LD5' } })
						// a fresh name: the GSE bound to that block by uuid follows to gcb7, the end state unique
						await tx.update(
							{ tagName: 'GSEControl', id: 'p1-ld0-gcb1' },
							{ attributes: { name: 'gcb7' } },
						)
					},
				],
				notFollowed: ['GSE cbName gcb3 control-block-name-shared'],
				expectedQueries: ['//default:GSE[@ldInst="LD5"][@cbName="gcb3"]'],
			},
		// access-point-named-by-three-subscribers.xml: P2 names P1's AP1 by an IEDName naming a device, a ClientLN and an Association; a first transaction adds an IEDName naming P3's AP1 by names
		'S3: AP2 renamed AP7, AP1 renamed AP7, AP2 renamed back, then the IEDName that named P3 given the text P1 -> the references that named P1 AP1 are listed, not that IEDName':
			{
				sourceXml: accessPointNamedByThreeSubscribers,
				allowIncoherentReferences:
					'the IEDName, the ClientLN and the Association name P1 AP1, which P1 holds no more',
				steps: [
					async (tx) => {
						created.iedName = await tx.addChild(
							{ tagName: 'GSEControl', id: 'p2-gcb' },
							{ tagName: 'IEDName', attributes: { apRef: 'AP1' }, value: 'P3' },
						)
					},
					async (tx) => {
						if (!created.iedName) throw new Error('the first step creates the IEDName')
						await tx.update(
							{ tagName: 'AccessPoint', id: 'p1-ap2' },
							{ attributes: { name: 'AP7' } },
						)
						await tx.update(
							{ tagName: 'AccessPoint', id: 'p1-ap1' },
							{ attributes: { name: 'AP7' } },
						)
						await tx.update(
							{ tagName: 'AccessPoint', id: 'p1-ap2' },
							{ attributes: { name: 'AP2' } },
						)
						await tx.update(created.iedName, { value: 'P1' })
					},
				],
				// the IEDName naming a device is left; the one named P3 at the rename is none the rename left
				notFollowed: [
					'Association apRef AP1 access-point-name-shared',
					'ClientLN apRef AP1 access-point-name-shared',
					'IEDName apRef AP1 access-point-name-shared',
				],
				expectedQueries: ['//default:IEDName[@apRef="AP1"][.="P1"][not(@ldInst)][not(@apUuid)]'],
			},
		// control-blocks-and-their-addresses.xml: a first transaction adds a GSE naming LD7 gcb3, a device no IED holds
		'S4: gcb3 of LD0 renamed gcb1 while gcb1 holds it, LD0 renamed LD7, that gcb1 renamed gcb7 -> the GSE naming LD7, which no device held at the rename, is not listed':
			{
				sourceXml: controlBlocksAndTheirAddresses,
				allowIncoherentReferences:
					'the GSE names gcb3, which no GSEControl of LD7 holds at the end',
				steps: [
					async (tx) => {
						await addNamesOnlyAddress({
							tx,
							connectedAp: 'p1-ap1-connected',
							tagName: 'GSE',
							ldInst: 'LD7',
							cbName: 'gcb3',
						})
					},
					async (tx) => {
						await tx.update(
							{ tagName: 'GSEControl', id: 'p1-ld0-gcb3' },
							{ attributes: { name: 'gcb1' } },
						)
						await tx.update({ tagName: 'LDevice', id: 'p1-ld0' }, { attributes: { inst: 'LD7' } })
						await tx.update(
							{ tagName: 'GSEControl', id: 'p1-ld0-gcb1' },
							{ attributes: { name: 'gcb7' } },
						)
					},
				],
				expectedQueries: ['//default:GSE[@ldInst="LD7"][@cbName="gcb3"]'],
			},
		// control-blocks-and-their-addresses.xml: LD0 holds gcb3, P1 holds LD1 too; a first transaction adds a GSE naming LD0 gcb3 by names
		'S5: LD0 renamed LD1 while P1 holds LD1, that LD1 renamed LD5, then gcb3 deleted -> the GSE stays LD0 and is listed logical-device-inst-shared':
			{
				sourceXml: controlBlocksAndTheirAddresses,
				allowIncoherentReferences: 'the GSE names LD0 gcb3, which P1 holds no more',
				steps: [
					namesOnlyGse,
					async (tx) => {
						await tx.update({ tagName: 'LDevice', id: 'p1-ld0' }, { attributes: { inst: 'LD1' } })
						await tx.update({ tagName: 'LDevice', id: 'p1-ld1' }, { attributes: { inst: 'LD5' } })
						await tx.delete({ tagName: 'GSEControl', id: 'p1-ld0-gcb3' })
					},
				],
				notFollowed: ['GSE ldInst LD0 logical-device-inst-shared'],
				expectedQueries: ['//default:GSE[@ldInst="LD0"][@cbName="gcb3"]'],
			},
		// control-blocks-and-their-addresses.xml: LD0 holds gcb1 and gcb3; a first transaction adds a GSE naming LD0 gcb3 by names
		'D2: gcb3 renamed gcb1 while gcb1 holds it, then the renamed block deleted -> the GSE stays gcb3 and is listed control-block-name-shared':
			{
				sourceXml: controlBlocksAndTheirAddresses,
				allowIncoherentReferences:
					'the GSE names gcb3, which no GSEControl of LD0 holds at the end',
				steps: [
					namesOnlyGse,
					async (tx) => {
						await tx.update(
							{ tagName: 'GSEControl', id: 'p1-ld0-gcb3' },
							{ attributes: { name: 'gcb1' } },
						)
						await tx.delete({ tagName: 'GSEControl', id: 'p1-ld0-gcb3' })
					},
				],
				notFollowed: ['GSE cbName gcb3 control-block-name-shared'],
				expectedQueries: ['//default:GSE[@ldInst="LD0"][@cbName="gcb3"]'],
			},
		// control-blocks-and-their-addresses.xml: P1 holds LD0 and LD1; a first transaction adds a GSE naming LD0 gcb3 by names
		'D1: LD0 renamed LD1 while P1 holds LD1, then the renamed device deleted -> the GSE stays LD0 and is listed logical-device-inst-shared':
			{
				sourceXml: controlBlocksAndTheirAddresses,
				allowIncoherentReferences: 'the GSE names LD0 gcb3, which P1 holds no more',
				steps: [
					namesOnlyGse,
					async (tx) => {
						await tx.update({ tagName: 'LDevice', id: 'p1-ld0' }, { attributes: { inst: 'LD1' } })
						await tx.delete({ tagName: 'LDevice', id: 'p1-ld0' })
					},
				],
				notFollowed: ['GSE ldInst LD0 logical-device-inst-shared'],
				expectedQueries: ['//default:GSE[@ldInst="LD0"][@cbName="gcb3"]'],
			},
	}

	runSclTestCases.withExport<ControlBlockAddressTestCase>({ testCases, act })
})

/** A case of the references a rename leaves in an IED with the `fix` right, listed by the commit preview. */
type KeptTestCase = SclTest.BaseXmlTestCase & {
	/** The writes of the one transaction. */
	write: (tx: Scl.Transaction) => Promise<void>
	/** The ids the commit preview lists as left by a rename in an IED with the `fix` right. */
	keptByRenames: string[]
}

// access-point-named-by-a-fix-ied.xml: P2, with the fix right, names P1's AP1 by a ClientLN (`apRef`, which no uuid
// binds). The commit preview replays the rename of AP1 on the log as it stood at that rename: an access point taking
// the name AP1 only after it shares nothing.
describe('the commit preview keeps the references a rename left in a fix IED, judged on the log up to the rename', () => {
	const testCases: SclTest.TestCases<KeptTestCase> = {
		'K1: AP1 renamed AP7, then an access point of P1 created, renamed AP1, then renamed AP5 -> the ClientLN of P2 is listed kept by the rename':
			{
				sourceXml: accessPointNamedByAFixIed,
				write: async (tx) => {
					await tx.update({ tagName: 'AccessPoint', id: 'p1-ap1' }, { attributes: { name: 'AP7' } })
					const created = await tx.addChild(
						{ tagName: 'IED', id: 'p1' },
						{ tagName: 'AccessPoint', attributes: { name: 'AP9' } },
					)
					await tx.update(created, { attributes: { name: 'AP1' } })
					await tx.update(created, { attributes: { name: 'AP5' } })
				},
				keptByRenames: ['p2-client-of-p1'],
				expectedQueries: [
					'//default:IED[@name="P2"]//default:ClientLN[@iedName="P1"][@apRef="AP1"]',
				],
			},
		// the hook left the ClientLN: the created access point held AP7 at the rename, renamed away only after it
		'K2: an access point of P1 created as AP7, AP1 renamed AP7, then the created one renamed AP5 -> nothing is listed kept by the rename':
			{
				sourceXml: accessPointNamedByAFixIed,
				write: async (tx) => {
					const created = await tx.addChild(
						{ tagName: 'IED', id: 'p1' },
						{ tagName: 'AccessPoint', attributes: { name: 'AP7' } },
					)
					await tx.update({ tagName: 'AccessPoint', id: 'p1-ap1' }, { attributes: { name: 'AP7' } })
					await tx.update(created, { attributes: { name: 'AP5' } })
				},
				keptByRenames: [],
				expectedQueries: [
					'//default:IED[@name="P2"]//default:ClientLN[@iedName="P1"][@apRef="AP1"]',
				],
			},
	}

	async function keptAct(params: SclTest.ActParams<KeptTestCase>): Promise<SclTest.ActResult> {
		const { source, testCase } = params
		let keptIds: string[] = []
		await source.transaction(async (tx) => {
			await testCase.write(tx)
			const kept = (await tx.cleanUp.commitPrune()).fixedKept
			keptIds = kept.filter((write) => write.step === 'renames').map((write) => write.record.id)
		})
		// asserted out of the transaction: a failed expectation is the case's assertion, not a refused commit
		expect(keptIds).toEqual(testCase.keptByRenames)
		await expectExportedQueries({ act: params })
		return { assertOn: 'source' }
	}

	runSclTestCases.withExport<KeptTestCase>({ testCases, act: keptAct })
})
