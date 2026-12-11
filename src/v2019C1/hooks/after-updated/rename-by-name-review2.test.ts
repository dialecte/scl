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

// The preview lists a reference a rename touched naming another element at the end than before the transaction.
describe('the commit preview judges each reference as it was at the rename', () => {
	/** The IEDName the first transaction of a case creates, kept for the step after it. */
	const created: { iedName?: Scl.Ref<'IEDName'> } = {}

	const testCases: SclTest.TestCases<ControlBlockAddressTestCase> = {
		// access-point-names-only-connected-ap.xml: P1 holds AP1 and AP2; a first transaction adds a ConnectedAP naming P1 AP1 by names
		'S1: AP1 renamed AP2 while AP2 holds it, AP2 renamed AP5, then P1 renamed P9 (the ConnectedAP follows to P9) -> the ConnectedAP is listed for its apName, access-point-name-held-by-none':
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
				notFollowed: ['ConnectedAP apName AP1 access-point-name-held-by-none'],
				expectedQueries: ['//default:ConnectedAP[@iedName="P9"][@apName="AP1"]'],
			},
		// control-blocks-and-their-addresses.xml: LD0 holds gcb1 and gcb3; a first transaction adds a GSE naming LD0 gcb3 by names
		'S2: gcb3 renamed gcb1 while gcb1 holds it, that gcb1 renamed gcb3, LD0 renamed LD5 (the GSE follows to LD5), that block renamed gcb7 -> the GSE is listed for its cbName, control-block-name-held-by-none':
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
				notFollowed: ['GSE cbName gcb3 control-block-name-held-by-none'],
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
					'Association apRef AP1 access-point-name-held-by-none',
					'ClientLN apRef AP1 access-point-name-held-by-none',
					'IEDName apRef AP1 access-point-name-held-by-none',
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
		'S5: LD0 renamed LD1 while P1 holds LD1, that LD1 renamed LD5, then gcb3 deleted -> the GSE stays LD0 and is listed logical-device-inst-held-by-none':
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
				notFollowed: ['GSE ldInst LD0 logical-device-inst-held-by-none'],
				expectedQueries: ['//default:GSE[@ldInst="LD0"][@cbName="gcb3"]'],
			},
		// control-blocks-and-their-addresses.xml: LD0 holds gcb1 and gcb3; a first transaction adds a GSE naming LD0 gcb3 by names
		'D2: gcb3 renamed gcb1 while gcb1 holds it, then the renamed block deleted -> the GSE stays gcb3 and is listed control-block-name-held-by-none':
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
				notFollowed: ['GSE cbName gcb3 control-block-name-held-by-none'],
				expectedQueries: ['//default:GSE[@ldInst="LD0"][@cbName="gcb3"]'],
			},
		// control-blocks-and-their-addresses.xml: P1 holds LD0 and LD1; a first transaction adds a GSE naming LD0 gcb3 by names
		'D1: LD0 renamed LD1 while P1 holds LD1, then the renamed device deleted -> the GSE stays LD0 and is listed logical-device-inst-held-by-none':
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
				notFollowed: ['GSE ldInst LD0 logical-device-inst-held-by-none'],
				expectedQueries: ['//default:GSE[@ldInst="LD0"][@cbName="gcb3"]'],
			},
		// access-point-names-only-connected-ap.xml: P1 and F each hold an AP1; a first transaction adds a ConnectedAP naming P1 AP1 by names
		"F4a: P1 renamed B (its ConnectedAP follows), F renamed B while P1 holds it, then P1 renamed C while F holds B -> the ConnectedAP P1's second rename left on B is listed ied-name-held-by-another":
			{
				sourceXml: accessPointNamesOnlyConnectedAp,
				steps: [
					async (tx) => {
						await tx.addChild(
							{ tagName: 'SubNetwork', id: 'w1' },
							{ tagName: 'ConnectedAP', attributes: { iedName: 'P1', apName: 'AP1' } },
						)
					},
					async (tx) => {
						await tx.update({ tagName: 'IED', id: 'p1' }, { attributes: { name: 'B' } })
						await tx.update({ tagName: 'IED', id: 'f' }, { attributes: { name: 'B' } })
						await tx.update({ tagName: 'IED', id: 'p1' }, { attributes: { name: 'C' } })
					},
				],
				// the ConnectedAP P1's second rename left on B names F's AP1 now: coherent and valid, only the list tells it
				notFollowed: ['ConnectedAP iedName B ied-name-held-by-another'],
				expectedQueries: ['//default:ConnectedAP[@iedName="B"][@apName="AP1"]'],
			},
		// control-blocks-and-their-addresses.xml: LD0 holds gcb1 and gcb3; a first transaction adds a GSE naming LD0 gcb3 by names
		'F4b: gcb3 renamed gcb5 (the GSE follows), gcb1 renamed gcb5 while gcb3 holds it, gcb3 renamed gcb6, then gcb1 renamed gcb7 -> the GSE the second rename of gcb3 left on gcb5 is listed control-block-name-held-by-none':
			{
				sourceXml: controlBlocksAndTheirAddresses,
				allowIncoherentReferences:
					'the GSE names gcb5, which no GSEControl of LD0 holds at the end',
				steps: [
					namesOnlyGse,
					async (tx) => {
						await tx.update(
							{ tagName: 'GSEControl', id: 'p1-ld0-gcb3' },
							{ attributes: { name: 'gcb5' } },
						)
						await tx.update(
							{ tagName: 'GSEControl', id: 'p1-ld0-gcb1' },
							{ attributes: { name: 'gcb5' } },
						)
						await tx.update(
							{ tagName: 'GSEControl', id: 'p1-ld0-gcb3' },
							{ attributes: { name: 'gcb6' } },
						)
						await tx.update(
							{ tagName: 'GSEControl', id: 'p1-ld0-gcb1' },
							{ attributes: { name: 'gcb7' } },
						)
					},
				],
				notFollowed: ['GSE cbName gcb5 control-block-name-held-by-none'],
				expectedQueries: ['//default:GSE[@ldInst="LD0"][@cbName="gcb5"][not(@cbUuid)]'],
			},
		// access-point-names-only-connected-ap.xml: P1 and F each hold an AP1; a first transaction adds a ConnectedAP naming P1 AP1 by names
		'F4c: P1 renamed B (its ConnectedAP follows), F renamed B while P1 holds it, then P1 renamed back P1 while F holds B -> the ConnectedAP left on B is listed ied-name-held-by-another':
			{
				sourceXml: accessPointNamesOnlyConnectedAp,
				steps: [
					async (tx) => {
						await tx.addChild(
							{ tagName: 'SubNetwork', id: 'w1' },
							{ tagName: 'ConnectedAP', attributes: { iedName: 'P1', apName: 'AP1' } },
						)
					},
					async (tx) => {
						await tx.update({ tagName: 'IED', id: 'p1' }, { attributes: { name: 'B' } })
						await tx.update({ tagName: 'IED', id: 'f' }, { attributes: { name: 'B' } })
						await tx.update({ tagName: 'IED', id: 'p1' }, { attributes: { name: 'P1' } })
					},
				],
				// P1 ends on its first name, the ConnectedAP its rename back left on B names F's AP1: coherent, only the list tells it
				notFollowed: ['ConnectedAP iedName B ied-name-held-by-another'],
				expectedQueries: ['//default:ConnectedAP[@iedName="B"][@apName="AP1"]'],
			},
		// access-point-names-only-connected-ap.xml: P1 holds AP1 and AP2, no AP9
		'F4f: a ConnectedAP naming P1 AP9 created by names, then AP1 renamed AP9 -> the created ConnectedAP, which named nothing at its creation, is listed access-point-name-held-by-another':
			{
				sourceXml: accessPointNamesOnlyConnectedAp,
				steps: [
					async (tx) => {
						await tx.addChild(
							{ tagName: 'SubNetwork', id: 'w1' },
							{ tagName: 'ConnectedAP', attributes: { iedName: 'P1', apName: 'AP9' } },
						)
						await tx.update(
							{ tagName: 'AccessPoint', id: 'p1-ap1' },
							{ attributes: { name: 'AP9' } },
						)
					},
				],
				notFollowed: ['ConnectedAP apName AP9 access-point-name-held-by-another'],
				expectedQueries: ['//default:ConnectedAP[@iedName="P1"][@apName="AP9"]'],
			},
		// control-blocks-and-their-addresses.xml: LD0 holds gcb1 and gcb3; a first transaction adds a GSE naming LD0 gcb3 by names
		'F4i: gcb3 renamed gcb5 (the GSE follows), that block deleted, then gcb1 renamed gcb5 -> the GSE, naming gcb1 now, is listed control-block-name-held-by-another':
			{
				sourceXml: controlBlocksAndTheirAddresses,
				allowInvalidOutput: {
					reason:
						'the GSE of gcb1 follows it to gcb5 by its uuid beside the names-only one left there: the state the renames leave, the case is what the preview lists then',
					violations: [{ check: 'uniqueness' }, { check: 'xsd' }],
				},
				steps: [
					namesOnlyGse,
					async (tx) => {
						await tx.update(
							{ tagName: 'GSEControl', id: 'p1-ld0-gcb3' },
							{ attributes: { name: 'gcb5' } },
						)
						await tx.delete({ tagName: 'GSEControl', id: 'p1-ld0-gcb3' })
						await tx.update(
							{ tagName: 'GSEControl', id: 'p1-ld0-gcb1' },
							{ attributes: { name: 'gcb5' } },
						)
					},
				],
				notFollowed: ['GSE cbName gcb5 control-block-name-held-by-another'],
				expectedQueries: ['//default:GSE[@ldInst="LD0"][@cbName="gcb5"]'],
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

// access-point-named-by-a-fix-ied.xml: P2, with the fix right, names P1's AP1 by a ClientLN (`apRef`, no uuid binds it)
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
		// the hook left the ClientLN (the created access point held AP7 at the rename): it named AP1 of P1 before the
		// transaction and names nothing at the end
		'K2: an access point of P1 created as AP7, AP1 renamed AP7, then the created one renamed AP5 -> the ClientLN of P2 is listed kept by the rename':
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
				keptByRenames: ['p2-client-of-p1'],
				expectedQueries: [
					'//default:IED[@name="P2"]//default:ClientLN[@iedName="P1"][@apRef="AP1"]',
				],
			},
	}
	async function keptAct(params: SclTest.ActParams<KeptTestCase>): Promise<SclTest.ActResult> {
		const { source, testCase } = params
		const seen: { kept: string[]; listed: string[] } = { kept: [], listed: [] }
		await source.transaction(async (tx) => {
			await testCase.write(tx)
			const { fixedKept, notFollowed = [] } = await tx.cleanUp.commitPrune()
			seen.kept = fixedKept.flatMap((write) => (write.step === 'renames' ? [write.record.id] : []))
			seen.listed = notFollowed.map((reference) => reference.element.id)
		})
		// out of the transaction (a failed expectation is no refused commit); a reference kept is never also listed
		const both = seen.listed.filter((id) => seen.kept.includes(id))
		expect({ kept: seen.kept, both }).toEqual({ kept: testCase.keptByRenames, both: [] })
		await expectExportedQueries({ act: params })
		return { assertOn: 'source' }
	}

	runSclTestCases.withExport<KeptTestCase>({ testCases, act: keptAct })
})
