import { actSteps, addNamesOnlyAddress } from './__tests__/control-block-address-test-steps'
import accessPointNamesOnlyConnectedAp from './fixtures/access-point-names-only-connected-ap.xml?raw'
import accessPointsNamedByEveryReferrer from './fixtures/access-points-named-by-every-referrer.xml?raw'
import controlBlocksAndTheirAddresses from './fixtures/control-blocks-and-their-addresses.xml?raw'
import iedNameNamingADeviceWithAStrayAccessPointUuid from './fixtures/iedname-naming-a-device-with-a-stray-access-point-uuid.xml?raw'
import oneSubscriptionByUuidAndByNames from './fixtures/one-subscription-by-uuid-and-by-names.xml?raw'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'
import { expectExportedQueries } from '@/v2019C1/test/expect-exported-queries'

import type { ControlBlockAddressTestCase } from './__tests__/control-block-address-test-steps.types'
import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

/** The case of an address rename, with the ids of the records the commit preview lists, which the case reads from the last step. */
type TestCase = ControlBlockAddressTestCase & { notFollowedIds?: () => string[] }

/** The ids the last step of the running case saw listed: a step reads them before its commit, the act asserts them after. */
let listedIds: string[] = []

/** Reads, inside a step, the ids of the records the commit preview lists as not followed. */
async function readListedIds(tx: Scl.Transaction): Promise<void> {
	const preview = await tx.cleanUp.commitPrune()
	listedIds = (preview.notFollowed ?? []).map((reference) => reference.element.id)
}

/**
 * The act of the address cases, then the ids listed and the cases' queries asserted inside the case: a missed one is an
 * assertion.
 */
async function act(params: SclTest.ActParams<TestCase>): Promise<SclTest.ActResult> {
	listedIds = []
	const result = await actSteps(params)
	expect(listedIds).toEqual(params.testCase.notFollowedIds?.() ?? listedIds)
	await expectExportedQueries({ act: params })
	return result
}

// one-subscription-by-uuid-and-by-names.xml: P1 reads P2 with an ExtRef naming it by names alone (the logical node it
// names, XCBR 9, is not P2's: no uuid to fill); P2, with no provenance, is a specification IED, whose LNode carries its
// specified naming (the id it gets at the import is read as any). A rename of an IED is judged over the transaction and listed in the
// commit preview like the other renames: the references naming it by names alone are left when another IED held its
// name, and the preview says so.
describe('an IED renamed while another IED holds or held its name leaves the references naming it by names alone and lists them', () => {
	const testCases: SclTest.TestCases<TestCase> = {
		'C7: P1 renamed P2, renamed P1 back, then P2 renamed P9 -> the ExtRef naming P2 by names stays on P2 and is listed ied-name-held-by-none':
			{
				sourceXml: oneSubscriptionByUuidAndByNames,
				allowIncoherentReferences:
					'the ExtRef names P2, which no IED holds at the end, and its XCBR 9 names no logical node already in the given document',
				steps: [
					async (tx) => {
						await tx.update({ tagName: 'IED', id: 'p1' }, { attributes: { name: 'P2' } })
						await tx.update({ tagName: 'IED', id: 'p1' }, { attributes: { name: 'P1' } })
						await tx.update({ tagName: 'IED', id: 'p2' }, { attributes: { name: 'P9' } })
						await readListedIds(tx)
					},
				],
				notFollowed: [
					'LNodeSpecNaming sIedName P2 ied-name-held-by-none',
					'ExtRef iedName P2 ied-name-held-by-none',
				],
				notFollowedIds: () => [expect.any(String), 'p1-names-only'],
				expectedQueries: ['//default:ExtRef[@intAddr="BlkOpn"][@iedName="P2"]'],
				unexpectedQueries: ['//default:ExtRef[@intAddr="BlkOpn"][@iedName="P9"]'],
			},
		'C8: p2 renamed P1 while p1 holds P1, then p1 renamed P5 -> the ExtRef naming P2 by names stays and is listed ied-name-held-by-none':
			{
				sourceXml: oneSubscriptionByUuidAndByNames,
				allowIncoherentReferences:
					'the ExtRef names P2, which no IED holds at the end, and its XCBR 9 names no logical node already in the given document',
				steps: [
					async (tx) => {
						await tx.update({ tagName: 'IED', id: 'p2' }, { attributes: { name: 'P1' } })
						await tx.update({ tagName: 'IED', id: 'p1' }, { attributes: { name: 'P5' } })
						await readListedIds(tx)
					},
				],
				notFollowed: [
					'LNodeSpecNaming sIedName P2 ied-name-held-by-none',
					'ExtRef iedName P2 ied-name-held-by-none',
				],
				notFollowedIds: () => [expect.any(String), 'p1-names-only'],
				expectedQueries: ['//default:ExtRef[@intAddr="BlkOpn"][@iedName="P2"]'],
			},
		// a reference created by names after the rename was never one the rename left
		'C11d: p2 renamed P1 while p1 holds P1, an ExtRef naming P2 by names created, then p1 renamed P5 -> only the ExtRef that was there is listed':
			{
				sourceXml: oneSubscriptionByUuidAndByNames,
				allowIncoherentReferences:
					'both ExtRef name P2, which no IED holds at the end, and the XCBR 9 of the first names no logical node already in the given document',
				steps: [
					async (tx) => {
						await tx.update({ tagName: 'IED', id: 'p2' }, { attributes: { name: 'P1' } })
						await tx.addChild(
							{ tagName: 'Inputs', id: 'p1-inputs' },
							{
								tagName: 'ExtRef',
								attributes: {
									iedName: 'P2',
									ldInst: 'LD0',
									prefix: 'Q0',
									lnClass: 'XCBR',
									lnInst: '9',
									doName: 'BlkCls',
									intAddr: 'BlkCls',
								},
							},
						)
						await tx.update({ tagName: 'IED', id: 'p1' }, { attributes: { name: 'P5' } })
						await readListedIds(tx)
					},
				],
				notFollowed: [
					'LNodeSpecNaming sIedName P2 ied-name-held-by-none',
					'ExtRef iedName P2 ied-name-held-by-none',
				],
				notFollowedIds: () => [expect.any(String), 'p1-names-only'],
				expectedQueries: [
					'//default:ExtRef[@intAddr="BlkOpn"][@iedName="P2"]',
					'//default:ExtRef[@intAddr="BlkCls"][@iedName="P2"]',
				],
			},
		// the apUuid of an IEDName naming a device belongs to the pair of an access point, which does not apply to it
		'C10: an IEDName naming a logical device by names, a stray apUuid naming nothing beside, its IED renamed P9 -> the IEDName text takes P9':
			{
				sourceXml: iedNameNamingADeviceWithAStrayAccessPointUuid,
				allowIncoherentReferences:
					'the IEDName names a logical device P1 does not hold and an apUuid naming no access point, in the given document already',
				steps: [
					async (tx) => {
						await tx.update({ tagName: 'IED', id: 'p1' }, { attributes: { name: 'P9' } })
					},
				],
				expectedQueries: [
					'//default:GSEControl[@name="gcb1"]/default:IEDName[@ldInst="LD9"][.="P9"]',
				],
				unexpectedQueries: ['//default:IEDName[.="P1"]'],
			},
	}

	runSclTestCases.withExport<TestCase>({ testCases, act })
})

// control-blocks-and-their-addresses.xml: a names-only GSE of LD0 gcb3 (made by a first transaction). A rename onto a
// name another element of its scope holds leaves it on the former name and lists it, whatever happens to the other
// element next: once written, the reference could no longer be told from one naming the holder.
describe('a control block or logical device renamed onto a name its scope holds leaves the GSE naming it by names alone and lists it', () => {
	async function namesOnlyGse(tx: Scl.Transaction): Promise<void> {
		await addNamesOnlyAddress({
			tx,
			connectedAp: 'p1-ap1-connected',
			tagName: 'GSE',
			ldInst: 'LD0',
			cbName: 'gcb3',
		})
	}

	const testCases: SclTest.TestCases<TestCase> = {
		'C9a: gcb3 renamed gcb1 while LD0 holds another gcb1, then that gcb1 renamed gcb7 -> the GSE stays gcb3 and is listed control-block-name-held-by-none':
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
						await tx.update(
							{ tagName: 'GSEControl', id: 'p1-ld0-gcb1' },
							{ attributes: { name: 'gcb7' } },
						)
					},
				],
				notFollowed: ['GSE cbName gcb3 control-block-name-held-by-none'],
				expectedQueries: ['//default:GSE[@ldInst="LD0"][@cbName="gcb3"][not(@cbUuid)]'],
				unexpectedQueries: ['//default:GSE[@ldInst="LD0"][@cbName="gcb1"]'],
			},
		'C9c: LD0 renamed LD1 while P1 holds another LD1, then that LD1 renamed LD5 -> the GSE stays LD0 and is listed logical-device-inst-held-by-none':
			{
				sourceXml: controlBlocksAndTheirAddresses,
				allowIncoherentReferences: 'the GSE names LD0, which P1 holds no more at the end',
				steps: [
					namesOnlyGse,
					async (tx) => {
						await tx.update({ tagName: 'LDevice', id: 'p1-ld0' }, { attributes: { inst: 'LD1' } })
						await tx.update({ tagName: 'LDevice', id: 'p1-ld1' }, { attributes: { inst: 'LD5' } })
					},
				],
				notFollowed: ['GSE ldInst LD0 logical-device-inst-held-by-none'],
				expectedQueries: ['//default:GSE[@ldInst="LD0"][@cbName="gcb3"][not(@cbUuid)]'],
				unexpectedQueries: ['//default:GSE[@ldInst="LD1"][@cbName="gcb3"]'],
			},
		// followed to gcb1 at the first rename, the GSE would name the other block once the renamed one leaves the name
		'C9d: gcb3 renamed gcb1 while LD0 holds another gcb1, then the renamed block renamed gcb9 -> the GSE stays gcb3 and is listed control-block-name-held-by-none':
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
						await tx.update(
							{ tagName: 'GSEControl', id: 'p1-ld0-gcb3' },
							{ attributes: { name: 'gcb9' } },
						)
					},
				],
				notFollowed: ['GSE cbName gcb3 control-block-name-held-by-none'],
				expectedQueries: ['//default:GSE[@ldInst="LD0"][@cbName="gcb3"][not(@cbUuid)]'],
				unexpectedQueries: ['//default:GSE[@ldInst="LD0"][@cbName="gcb1"][not(@cbUuid)]'],
			},
	}

	runSclTestCases.withExport<TestCase>({ testCases, act })
})

// access-point-names-only-connected-ap.xml: a names-only ConnectedAP of P1 AP1 (made by a first transaction). The names
// another access point held only before or after the rename do not make it undecidable.
describe('an access point renamed onto a name another access point held only before the rename is followed by the ConnectedAP naming it by names alone', () => {
	const testCases: SclTest.TestCases<TestCase> = {
		'C9b: AP2 renamed AP7, AP2 renamed back AP2, AP1 renamed AP7 -> the ConnectedAP takes AP7 and nothing is listed':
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
						await tx.update(
							{ tagName: 'AccessPoint', id: 'p1-ap2' },
							{ attributes: { name: 'AP7' } },
						)
						await tx.update(
							{ tagName: 'AccessPoint', id: 'p1-ap2' },
							{ attributes: { name: 'AP2' } },
						)
						await tx.update(
							{ tagName: 'AccessPoint', id: 'p1-ap1' },
							{ attributes: { name: 'AP7' } },
						)
					},
				],
				expectedQueries: ['//default:ConnectedAP[@iedName="P1"][@apName="AP7"]'],
				unexpectedQueries: ['//default:ConnectedAP[@apName="AP1"]'],
			},
	}

	runSclTestCases.withExport<TestCase>({ testCases, act })
})

// A reference is one the rename left, and the preview lists it, only when it was there at the rename and the transaction
// left it as it was: one created or written by names after it follows the renames after it as the hook judged.
describe('the references an access point rename left are the ones that were there at the rename', () => {
	/** The two ConnectedAP the first transaction creates, kept for the steps after it and the ids listed. */
	const created: { first?: Scl.Ref<'ConnectedAP'>; second?: Scl.Ref<'ConnectedAP'> } = {}

	const testCases: SclTest.TestCases<TestCase> = {
		'C11a: AP1 renamed AP7, a ConnectedAP naming AP7 created, AP7 renamed AP8 -> the created ConnectedAP takes AP8':
			{
				sourceXml: accessPointNamesOnlyConnectedAp,
				steps: [
					async (tx) => {
						await tx.update(
							{ tagName: 'AccessPoint', id: 'p1-ap1' },
							{ attributes: { name: 'AP7' } },
						)
						await tx.addChild(
							{ tagName: 'SubNetwork', id: 'w1' },
							{ tagName: 'ConnectedAP', attributes: { iedName: 'P1', apName: 'AP7' } },
						)
						await tx.update(
							{ tagName: 'AccessPoint', id: 'p1-ap1' },
							{ attributes: { name: 'AP8' } },
						)
					},
				],
				expectedQueries: ['//default:ConnectedAP[@iedName="P1"][@apName="AP8"]'],
				unexpectedQueries: ['//default:ConnectedAP[@apName="AP7"]'],
			},
		// the IED name another IED takes after the rename is none the hook saw: the access point name is what stopped it
		'C11b: AP2 renamed AP7, AP1 renamed AP7, AP2 renamed back, then another IED takes the name P1 -> the ConnectedAP is listed access-point-name-held-by-none':
			{
				sourceXml: accessPointNamesOnlyConnectedAp,
				allowIncoherentReferences: 'the ConnectedAP names AP1, which P1 holds no more',
				steps: [
					async (tx) => {
						await tx.addChild(
							{ tagName: 'SubNetwork', id: 'w1' },
							{ tagName: 'ConnectedAP', attributes: { iedName: 'P1', apName: 'AP1' } },
						)
					},
					async (tx) => {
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
						await tx.update({ tagName: 'IED', id: 'f' }, { attributes: { name: 'P1' } })
						await tx.update({ tagName: 'IED', id: 'f' }, { attributes: { name: 'F' } })
					},
				],
				notFollowed: ['ConnectedAP apName AP1 access-point-name-held-by-none'],
				expectedQueries: ['//default:ConnectedAP[@iedName="P1"][@apName="AP1"]'],
				unexpectedQueries: ['//default:ConnectedAP[@apName="AP7"]'],
			},
		// X and the two ExtCtrl naming AP1 by names are left by the rename; Y, written to AP1 after it (unique in its subnetwork), is none the rename left
		'C11c: two ConnectedAP, the first left ambiguous by the rename of AP1, the second given apName AP1 after it -> the first and the two ExtCtrl are listed, not the second':
			{
				sourceXml: accessPointsNamedByEveryReferrer,
				allowIncoherentReferences:
					'both ConnectedAP and both ExtCtrl name AP1, which P1 holds no more',
				steps: [
					async (tx) => {
						created.first = await tx.addChild(
							{ tagName: 'SubNetwork', id: 'w1' },
							{ tagName: 'ConnectedAP', attributes: { iedName: 'P1', apName: 'AP1' } },
						)
						created.second = await tx.addChild(
							{ tagName: 'SubNetwork', id: 'w2' },
							{ tagName: 'ConnectedAP', attributes: { iedName: 'P1', apName: 'AP3' } },
						)
					},
					async (tx) => {
						const { second } = created
						if (!second) throw new Error('the first transaction creates both ConnectedAP')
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
						await tx.update(second, { attributes: { apName: 'AP1' } })
						await readListedIds(tx)
					},
				],
				notFollowed: [
					'ConnectedAP apName AP1 access-point-name-held-by-none',
					'ExtCtrl apRef AP1 access-point-name-held-by-none',
					'ExtCtrl apRef AP1 access-point-name-held-by-none',
				],
				notFollowedIds: () => [
					created.first?.id ?? 'the first was not created',
					'p1-extctrl-relative',
					'p2-extctrl-of-p1',
				],
				expectedQueries: ['//default:ConnectedAP[@apName="AP1"]'],
			},
	}

	runSclTestCases.withExport<TestCase>({ testCases, act })
})
