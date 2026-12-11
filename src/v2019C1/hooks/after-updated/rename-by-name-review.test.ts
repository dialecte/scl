import { actSteps, addNamesOnlyAddress } from './__tests__/control-block-address-test-steps'
import accessPointNamedByThreeSubscribers from './fixtures/access-point-named-by-three-subscribers.xml?raw'
import accessPointNamesOnlyConnectedAp from './fixtures/access-point-names-only-connected-ap.xml?raw'
import accessPointsNamedByEveryReferrer from './fixtures/access-points-named-by-every-referrer.xml?raw'
import controlBlocksAndTheirAddresses from './fixtures/control-blocks-and-their-addresses.xml?raw'
import iedNameNamingADeviceWithAStrayAccessPointUuid from './fixtures/iedname-naming-a-device-with-a-stray-access-point-uuid.xml?raw'
import oneSubscriptionByUuidAndByNames from './fixtures/one-subscription-by-uuid-and-by-names.xml?raw'

import { describe } from 'vitest'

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

// The commit's preview judges each rename at the update that renamed it, not at an earlier update of the renamed record
// (a description): what another element did between the two is what the rename's hook saw.
describe('a rename after another update of the renamed record is judged at the rename by the commit preview', () => {
	const testCases: SclTest.TestCases<ControlBlockAddressTestCase> = {
		// access-points-named-by-every-referrer.xml: the two ExtCtrl name P1's AP1 by apRef; a first transaction adds a ConnectedAP naming P1 AP1 by names
		'R1a: AP1 given a description, AP2 renamed AP1, then AP1 renamed AP7 -> the ConnectedAP and the two ExtCtrl stay on AP1 and are listed access-point-name-held-by-another':
			{
				sourceXml: accessPointsNamedByEveryReferrer,
				allowIncoherentReferences:
					"the ConnectedAP and both ExtCtrl name AP1, which is P1's AP2 at the end, not the access point holding their logical node",
				steps: [
					async (tx) => {
						await tx.addChild(
							{ tagName: 'SubNetwork', id: 'w1' },
							{ tagName: 'ConnectedAP', attributes: { iedName: 'P1', apName: 'AP1' } },
						)
					},
					async (tx) => {
						await tx.update({ tagName: 'AccessPoint', id: 'p1-ap1' }, { attributes: { desc: 'x' } })
						await tx.update(
							{ tagName: 'AccessPoint', id: 'p1-ap2' },
							{ attributes: { name: 'AP1' } },
						)
						await tx.update(
							{ tagName: 'AccessPoint', id: 'p1-ap1' },
							{ attributes: { name: 'AP7' } },
						)
					},
				],
				notFollowed: [
					'ConnectedAP apName AP1 access-point-name-held-by-another',
					'ExtCtrl apRef AP1 access-point-name-held-by-another',
					'ExtCtrl apRef AP1 access-point-name-held-by-another',
				],
				expectedQueries: ['//default:ConnectedAP[@iedName="P1"][@apName="AP1"]'],
				unexpectedQueries: [
					'//default:ConnectedAP[@apName="AP7"]',
					'//default:ExtCtrl[@apRef="AP7"]',
				],
			},
		// one-subscription-by-uuid-and-by-names.xml: P1's ExtRef names P2 by names alone; P2 is a specification IED (no provenance) whose LNode carries its specified naming
		'R1b: P2 given a description, P1 renamed P2, P2 renamed P9, P1 renamed back -> the ExtRef and the specified naming stay on P2 and are listed ied-name-held-by-none':
			{
				sourceXml: oneSubscriptionByUuidAndByNames,
				allowIncoherentReferences:
					'the ExtRef names P2, which no IED holds at the end, and its XCBR 9 names no logical node already in the given document',
				steps: [
					async (tx) => {
						await tx.update({ tagName: 'IED', id: 'p2' }, { attributes: { desc: 'x' } })
						await tx.update({ tagName: 'IED', id: 'p1' }, { attributes: { name: 'P2' } })
						await tx.update({ tagName: 'IED', id: 'p2' }, { attributes: { name: 'P9' } })
						await tx.update({ tagName: 'IED', id: 'p1' }, { attributes: { name: 'P1' } })
					},
				],
				notFollowed: [
					'LNodeSpecNaming sIedName P2 ied-name-held-by-none',
					'ExtRef iedName P2 ied-name-held-by-none',
				],
				expectedQueries: ['//default:ExtRef[@intAddr="BlkOpn"][@iedName="P2"]'],
				unexpectedQueries: ['//default:ExtRef[@intAddr="BlkOpn"][@iedName="P9"]'],
			},
		// control-blocks-and-their-addresses.xml: LD0 holds gcb1 and gcb3; a first transaction adds a GSE naming LD0 gcb3 by names
		'R1c: gcb3 given a description, gcb1 renamed gcb3, gcb3 renamed gcb5, gcb1 renamed back -> the GSE stays gcb3 and is listed control-block-name-held-by-none':
			{
				sourceXml: controlBlocksAndTheirAddresses,
				allowIncoherentReferences:
					'the GSE names gcb3, which no GSEControl of LD0 holds at the end',
				steps: [
					async (tx) => {
						await addNamesOnlyAddress({
							tx,
							connectedAp: 'p1-ap1-connected',
							tagName: 'GSE',
							ldInst: 'LD0',
							cbName: 'gcb3',
						})
					},
					async (tx) => {
						await tx.update(
							{ tagName: 'GSEControl', id: 'p1-ld0-gcb3' },
							{ attributes: { desc: 'x' } },
						)
						await tx.update(
							{ tagName: 'GSEControl', id: 'p1-ld0-gcb1' },
							{ attributes: { name: 'gcb3' } },
						)
						await tx.update(
							{ tagName: 'GSEControl', id: 'p1-ld0-gcb3' },
							{ attributes: { name: 'gcb5' } },
						)
						await tx.update(
							{ tagName: 'GSEControl', id: 'p1-ld0-gcb1' },
							{ attributes: { name: 'gcb1' } },
						)
					},
				],
				notFollowed: ['GSE cbName gcb3 control-block-name-held-by-none'],
				expectedQueries: ['//default:GSE[@ldInst="LD0"][@cbName="gcb3"][not(@cbUuid)]'],
				unexpectedQueries: ['//default:GSE[@ldInst="LD0"][@cbName="gcb5"]'],
			},
	}

	runSclTestCases.withExport<ControlBlockAddressTestCase>({ testCases, act })
})

// A reference the transaction wrote after a rename is none that rename left: its text, the IED it names or the context
// of its address changed after the rename, the commit's preview does not list it for that rename.
describe('a reference written after a rename, in its text, its IED or its context, is not listed for that rename', () => {
	/** The ConnectedAP and the GSE the first transactions create, kept for the steps after them. */
	const created: { connectedAp?: Scl.Ref<'ConnectedAP'>; gse?: Scl.Ref<'GSE'> } = {}

	const testCases: SclTest.TestCases<ControlBlockAddressTestCase> = {
		// iedname-naming-a-device-with-a-stray-access-point-uuid.xml: P2's IEDName names P1 by its text, no uuid of the IED
		'R2: the IEDName text set P2, P1 renamed P2 while P2 holds it, the text set back P1, P2 renamed P3 -> nothing is listed':
			{
				sourceXml: iedNameNamingADeviceWithAStrayAccessPointUuid,
				allowIncoherentReferences:
					'the IEDName names P1, which no IED holds at the end, and a logical device and an apUuid naming nothing, in the given document already',
				steps: [
					async (tx) => {
						await tx.update({ tagName: 'IEDName', id: 'p2-names-device' }, { value: 'P2' })
						await tx.update({ tagName: 'IED', id: 'p1' }, { attributes: { name: 'P2' } })
						await tx.update({ tagName: 'IEDName', id: 'p2-names-device' }, { value: 'P1' })
						await tx.update({ tagName: 'IED', id: 'p2' }, { attributes: { name: 'P3' } })
					},
				],
				expectedQueries: ['//default:GSEControl[@name="gcb1"]/default:IEDName[.="P1"]'],
			},
		// access-point-names-only-connected-ap.xml: P1 holds AP1 and AP2, F holds AP1; a first transaction adds a ConnectedAP naming F AP1 by names
		'R5a: AP2 renamed AP7, AP1 renamed AP7, AP2 renamed back, then the ConnectedAP pointed at P1 -> nothing is listed':
			{
				sourceXml: accessPointNamesOnlyConnectedAp,
				allowIncoherentReferences: 'the ConnectedAP names P1 AP1, which P1 holds no more',
				steps: [
					async (tx) => {
						created.connectedAp = await tx.addChild(
							{ tagName: 'SubNetwork', id: 'w1' },
							{ tagName: 'ConnectedAP', attributes: { iedName: 'F', apName: 'AP1' } },
						)
					},
					async (tx) => {
						if (!created.connectedAp) throw new Error('the first step creates the ConnectedAP')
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
						await tx.update(created.connectedAp, { attributes: { iedName: 'P1' } })
					},
				],
				expectedQueries: ['//default:ConnectedAP[@iedName="P1"][@apName="AP1"]'],
			},
		// control-blocks-and-their-addresses.xml: LD0 holds gcb1 and gcb3, LD1 no gcb3; a first transaction adds a GSE naming LD1 gcb3 by names
		'R5b: gcb3 of LD0 renamed gcb1 while LD0 holds gcb1, that gcb1 renamed gcb7, then the GSE given ldInst LD0 -> nothing is listed':
			{
				sourceXml: controlBlocksAndTheirAddresses,
				allowIncoherentReferences:
					'the GSE names gcb3, which no GSEControl of LD0 holds at the end',
				steps: [
					async (tx) => {
						created.gse = await tx.addChild(
							{ tagName: 'ConnectedAP', id: 'p1-ap1-connected' },
							{ tagName: 'GSE', attributes: { ldInst: 'LD1', cbName: 'gcb3' } },
						)
					},
					async (tx) => {
						if (!created.gse) throw new Error('the first step creates the GSE')
						await tx.update(
							{ tagName: 'GSEControl', id: 'p1-ld0-gcb3' },
							{ attributes: { name: 'gcb1' } },
						)
						await tx.update(
							{ tagName: 'GSEControl', id: 'p1-ld0-gcb1' },
							{ attributes: { name: 'gcb7' } },
						)
						await tx.update(created.gse, { attributes: { ldInst: 'LD0' } })
					},
				],
				expectedQueries: ['//default:GSE[@ldInst="LD0"][@cbName="gcb3"]'],
			},
	}

	runSclTestCases.withExport<ControlBlockAddressTestCase>({ testCases, act })
})

// access-point-names-only-connected-ap.xml: P1 holds AP1, F holds AP1; a first transaction adds a ConnectedAP naming P1 AP1 by names.
// The preview reads the IED name an access point's rename saw: the IED's name at the rename, not the one it holds at the end.
describe('an access point rename is judged by the commit preview on the name its IED held at the rename', () => {
	const testCases: SclTest.TestCases<ControlBlockAddressTestCase> = {
		'R4: F renamed P1, AP1 renamed AP7, F renamed G, P1 renamed P9, F renamed P1 again -> the ConnectedAP is listed for its apName and its iedName, ied-name-held-by-another':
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
						await tx.update({ tagName: 'IED', id: 'f' }, { attributes: { name: 'P1' } })
						await tx.update(
							{ tagName: 'AccessPoint', id: 'p1-ap1' },
							{ attributes: { name: 'AP7' } },
						)
						await tx.update({ tagName: 'IED', id: 'f' }, { attributes: { name: 'G' } })
						await tx.update({ tagName: 'IED', id: 'p1' }, { attributes: { name: 'P9' } })
						// F takes the name P1 again: the ConnectedAP names an IED of the document at the end
						await tx.update({ tagName: 'IED', id: 'f' }, { attributes: { name: 'P1' } })
					},
				],
				notFollowed: [
					'ConnectedAP apName AP1 ied-name-held-by-another',
					'ConnectedAP iedName P1 ied-name-held-by-another',
				],
				expectedQueries: ['//default:ConnectedAP[@iedName="P1"][@apName="AP1"]'],
			},
	}

	runSclTestCases.withExport<ControlBlockAddressTestCase>({ testCases, act })
})

// A write of a reference's parent re-bases it only when it changes the name the reference reads there (the IED name of
// a GSE's ConnectedAP); a deleted specification IED's specified namings are judged as its own.
describe('the commit preview re-bases a reference only on what names it, and reads a deleted IED by its kind', () => {
	/** The GSE the first transaction creates, kept for the step after it. */
	const created: { gse?: Scl.Ref<'GSE'> } = {}

	const testCases: SclTest.TestCases<ControlBlockAddressTestCase> = {
		// control-blocks-and-their-addresses.xml: LD0 holds gcb1 and gcb3; a first transaction adds a GSE naming LD0 gcb3 by names
		"R6a: gcb3 renamed gcb1 while LD0 holds gcb1, that gcb1 renamed gcb7, then the GSE's ConnectedAP given apName AP9 -> the GSE is listed control-block-name-held-by-none":
			{
				sourceXml: controlBlocksAndTheirAddresses,
				allowIncoherentReferences:
					'the GSE names gcb3, which no GSEControl of LD0 holds at the end, and its ConnectedAP AP9, which P1 does not hold',
				steps: [
					async (tx) => {
						created.gse = await tx.addChild(
							{ tagName: 'ConnectedAP', id: 'p1-ap1-connected' },
							{ tagName: 'GSE', attributes: { ldInst: 'LD0', cbName: 'gcb3' } },
						)
					},
					async (tx) => {
						await tx.update(
							{ tagName: 'GSEControl', id: 'p1-ld0-gcb3' },
							{ attributes: { name: 'gcb1' } },
						)
						await tx.update(
							{ tagName: 'GSEControl', id: 'p1-ld0-gcb1' },
							{ attributes: { name: 'gcb7' } },
						)
						await tx.update(
							{ tagName: 'ConnectedAP', id: 'p1-ap1-connected' },
							{ attributes: { apName: 'AP9', apUuid: undefined } },
						)
					},
				],
				notFollowed: ['GSE cbName gcb3 control-block-name-held-by-none'],
				expectedQueries: ['//default:GSE[@ldInst="LD0"][@cbName="gcb3"]'],
			},
		// one-subscription-by-uuid-and-by-names.xml: P2 is a specification IED, the LNode bound to its breaker specified on it
		'R6b: P2 renamed P1 while P1 holds it, P1 renamed P5, then the LNode given iedName P7 -> the specified naming and the ExtRef are listed ied-name-held-by-none':
			{
				sourceXml: oneSubscriptionByUuidAndByNames,
				allowIncoherentReferences:
					'the ExtRef names P2, which no IED holds at the end, and its XCBR 9 names no logical node already in the given document',
				allowInvalidOutput: {
					reason:
						'the LNode names P7 by the caller while its lnUuid names the breaker of the IED now named P1: the state the case leaves',
					violations: [{ check: 'references' }],
				},
				steps: [
					async (tx) => {
						await tx.update({ tagName: 'IED', id: 'p2' }, { attributes: { name: 'P1' } })
						await tx.update({ tagName: 'IED', id: 'p1' }, { attributes: { name: 'P5' } })
						await tx.update(
							{ tagName: 'LNode', id: 'lnode-bound' },
							{ attributes: { iedName: 'P7' } },
						)
					},
				],
				notFollowed: [
					'LNodeSpecNaming sIedName P2 ied-name-held-by-none',
					'ExtRef iedName P2 ied-name-held-by-none',
				],
				expectedQueries: ['//default:ExtRef[@intAddr="BlkOpn"][@iedName="P2"]'],
			},
		// one-subscription-by-uuid-and-by-names.xml: P2 is a specification IED, the LNode bound to its breaker specified on it
		'R8: P2 renamed P1 while P1 holds it, then P2 deleted -> the specified naming and the ExtRef are listed ied-name-held-by-none':
			{
				sourceXml: oneSubscriptionByUuidAndByNames,
				allowIncoherentReferences:
					'the specified naming and the ExtRef name P2, which no IED holds at the end, and the ExtRef its XCBR 9, already in the given document',
				steps: [
					async (tx) => {
						await tx.update({ tagName: 'IED', id: 'p2' }, { attributes: { name: 'P1' } })
						await tx.delete({ tagName: 'IED', id: 'p2' })
					},
				],
				notFollowed: [
					'LNodeSpecNaming sIedName P2 ied-name-held-by-none',
					'ExtRef iedName P2 ied-name-held-by-none',
				],
				expectedQueries: ['//default:ExtRef[@intAddr="BlkOpn"][@iedName="P2"]'],
			},
		// access-point-named-by-three-subscribers.xml: P2 names P1's AP1 by an IEDName naming a device, a ClientLN and an Association
		'R9: AP2 renamed AP9 and the preview read, then AP2 renamed AP7, AP1 renamed AP7, AP2 renamed back -> the second preview lists the three references':
			{
				sourceXml: accessPointNamedByThreeSubscribers,
				allowIncoherentReferences: 'the three references name AP1, which P1 holds no more',
				steps: [
					async (tx) => {
						const ap2 = { tagName: 'AccessPoint', id: 'p1-ap2' } as const
						await tx.update(ap2, { attributes: { name: 'AP9' } })
						// a first preview of the same transaction: the second reads what the writes after it staged
						await tx.cleanUp.commitPrune()
						await tx.update(ap2, { attributes: { name: 'AP7' } })
						await tx.update(
							{ tagName: 'AccessPoint', id: 'p1-ap1' },
							{ attributes: { name: 'AP7' } },
						)
						await tx.update(ap2, { attributes: { name: 'AP2' } })
					},
				],
				notFollowed: [
					'Association apRef AP1 access-point-name-held-by-none',
					'ClientLN apRef AP1 access-point-name-held-by-none',
					'IEDName apRef AP1 access-point-name-held-by-none',
				],
				expectedQueries: ['//default:ClientLN[@iedName="P1"][@apRef="AP1"]'],
			},
	}

	runSclTestCases.withExport<ControlBlockAddressTestCase>({ testCases, act })
})
