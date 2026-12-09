import { refusalOf } from './received-dataflow-ieds-test-steps'

import type { CommitRefusalSeen } from './received-dataflow-ieds-test-steps.types'
import type { RenamedControlBlockTestCase } from './received-renamed-control-blocks-test-steps.types'
import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

/** The ids of the writes the commit preview lists as left by a rename in a received or fix IED. */
export async function keptByRenamesOf(tx: Scl.Transaction): Promise<string[]> {
	const preview = await tx.cleanUp.commitPrune({ collect: true })
	return preview.fixedKept
		.filter((write) => write.step === 'renames')
		.map((write) => write.record.id)
}

/** The GOOSE control block `gcbN`, with the uuid `00000000-0000-4000-8000-00000000c0b1`, created in the LN0 of X's LD0. */
export async function createControlBlock(tx: Scl.Transaction): Promise<Scl.Ref<'GSEControl'>> {
	return await tx.addChild(
		{ tagName: 'LN0', id: 'ln0-x' },
		{
			tagName: 'GSEControl',
			attributes: {
				name: 'gcbN',
				appID: 'gcbN',
				confRev: '1',
				datSet: 'DS1',
				uuid: '00000000-0000-4000-8000-00000000c0b1',
			},
		},
	)
}

/** A GSE of LD0 under X's AP1 connection, naming `gcbN` by its names, and by its uuid when `byUuid` is set. */
export async function addAddressOfControlBlock(params: {
	tx: Scl.Transaction
	byUuid: boolean
}): Promise<void> {
	const { tx, byUuid } = params
	const address = await tx.addChild(
		{ tagName: 'ConnectedAP', id: 'cap-x' },
		{
			tagName: 'GSE',
			attributes: byUuid
				? { ldInst: 'LD0', cbName: 'gcbN', cbUuid: '00000000-0000-4000-8000-00000000c0b1' }
				: { ldInst: 'LD0', cbName: 'gcbN' },
		},
	)
	const multicast = await tx.addChild(address, { tagName: 'Address' })
	await tx.addChild(multicast, {
		tagName: 'P',
		attributes: { type: 'MAC-Address' },
		value: '01-0C-CD-01-00-09',
	})
	await tx.addChild(multicast, { tagName: 'P', attributes: { type: 'APPID' }, value: '0009' })
}

/** The control block `gcbN` of X as it is stored, by its name. */
export async function storedControlBlockN(tx: Scl.Transaction): Promise<Scl.Ref<'GSEControl'>> {
	const [controlBlock] = await tx.findByAttributes({
		tagName: 'GSEControl',
		attributes: { name: 'gcbN' },
	})
	if (!controlBlock) throw new Error('no control block gcbN in X')
	return { tagName: 'GSEControl', id: controlBlock.id }
}

/** Commits the case's setup, then its write with the preview read before the commit; returns the refusal and the preview. */
export async function commitWithPreview(params: {
	source: SclTest.ActParams<RenamedControlBlockTestCase>['source']
	testCase: RenamedControlBlockTestCase
}): Promise<{ refused: CommitRefusalSeen | undefined; kept: string[] }> {
	const { source, testCase } = params
	for (const step of testCase.setup ?? []) {
		await source.transaction(step)
	}
	let kept: string[] = []
	const refused = await refusalOf({
		source,
		write: async function writeAndPreview(tx) {
			await testCase.write(tx)
			kept = await keptByRenamesOf(tx)
		},
	})
	return { refused, kept }
}
