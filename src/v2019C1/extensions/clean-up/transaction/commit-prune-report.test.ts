import anIedAndABayXml from '../../../hooks/before-commit/fixtures/an-ied-with-two-logical-devices-and-a-bay.xml?raw'
import twoGooseDataSetsXml from '../../../hooks/before-commit/fixtures/commit-plan-two-goose-data-sets-of-one-entry.xml?raw'
import twoSubNetworksXml from '../../../hooks/before-commit/fixtures/commit-plan-two-subnetworks-one-with-one-access-point.xml?raw'
import lnodesBoundToADeviceXml from '../../../hooks/before-commit/fixtures/lnodes-bound-to-a-device.xml?raw'
import objectReferenceValuesReadByAFixIedXml from '../../../hooks/before-commit/fixtures/object-reference-values-read-by-a-fix-ied.xml?raw'
import twoSubstationsAndALineXml from '../../../hooks/before-commit/fixtures/two-substations-and-a-line.xml?raw'
import breakerSubscribedByAFullAndAFixIedXml from '../../../hooks/before-delete/fixtures/breaker-subscribed-by-a-full-and-a-fix-ied.xml?raw'
import labelledBayWithToolDataXml from './fixtures/commit-prune-a-labelled-bay-with-tool-data.xml?raw'
import logicalNodeWithOwnTypeXml from './fixtures/commit-prune-a-logical-node-with-its-own-type.xml?raw'
import labelsAndLoneSubNetworkXml from './fixtures/commit-prune-labels-and-a-lone-subnetwork.xml?raw'
import twoLanguagesXml from './fixtures/commit-prune-two-objects-labelled-in-two-languages.xml?raw'

import { toDialecteError } from '@dialecte/core'
import { readHookReport } from '@dialecte/core/helpers'
import { describe, expect } from 'vitest'

import { COMMIT_PRUNE_REPORT } from '@/v2019C1'
import { ALL_XMLNS_NAMESPACES, CUSTOM_RECORD_ID_ATTRIBUTE, runSclTestCases } from '@/v2019C1/test'

import type { CommitPrune } from './commit-prune.types'
import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test/hydrated-test.types'

type Write = (tx: Scl.Transaction) => Promise<void>
type Source = SclTest.ActParams<SclTest.BaseXmlTestCase>['source']

type ParityCase = SclTest.BaseXmlTestCase & {
	/** What the transaction writes. */
	write: Write
	/** The parts of the report the case fills, as {@link partsOf} names them: what it proves equal is not empty. */
	parts: string[]
}

const id = CUSTOM_RECORD_ID_ATTRIBUTE
const ns = ALL_XMLNS_NAMESPACES

// Protection (full right) and Control (fix right, another project's) on one subnetwork, neither stamped yet
const fullAndFixIedsOnASubNetwork = /* xml */ `
	<SCL ${ns} ${id}="root">
		<Header ${id}="header" id="Project" uuid="11111111-2222-3333-4444-555555555555" version="2" revision="B" />
		<Communication ${id}="communication">
			<SubNetwork ${id}="station-bus" name="StationBus" type="8-MMS">
				<ConnectedAP ${id}="protection-connected-ap" iedName="Protection" apName="AP1" />
				<ConnectedAP ${id}="control-connected-ap" iedName="Control" apName="AP1" />
			</SubNetwork>
		</Communication>
		<IED ${id}="protection" name="Protection">
			<AccessPoint ${id}="protection-access-point" name="AP1" />
		</IED>
		<IED ${id}="control" name="Control" engRight="fix" owner="OtherProject">
			<AccessPoint ${id}="control-access-point" name="AP1" />
		</IED>
	</SCL>
`

/** What one case reads: the report, the previews it must equal, the staged operations with and without reports. */
type Parity = {
	report: CommitPrune | undefined
	preview: CommitPrune
	sameCallbackPreview: CommitPrune | undefined
	withReports: string[]
	withoutReports: string[]
}

// The report a prepare asks for is what `commitPrune()` reads last in the callback: the commit's steps, run once.
describe('the commit-prune report of a prepare - the preview of commitPrune, from one run of the commit', () => {
	const testCases: SclTest.TestCases<ParityCase> = {
		// B1's Labels holds a Label and a tool's Private: an entry, its locked address and its unlocked text property
		'the last Label of a Labels holding tool data deleted → the report is the preview (a container and its holds)':
			{
				sourceXml: labelledBayWithToolDataXml,
				parts: ['containers'],
				write: deleting([{ tagName: 'Label', id: 'b1-label-en' }]),
			},
		// B1 and B2 are labelled in French only, B3 in English and French
		'one language removed from three labelled bays → the report is the preview (two containers, in order)':
			{
				sourceXml: twoLanguagesXml,
				parts: ['containers'],
				write: deleting([
					{ tagName: 'Label', id: 'b3-fr' },
					{ tagName: 'Label', id: 'b2-fr' },
					{ tagName: 'Label', id: 'b1-fr' },
				]),
			},
		// Bus_A connects IED1 only
		'the only connected access point of Bus_A moved to Bus_B → the report is the preview (a move empties a container)':
			{
				sourceXml: twoSubNetworksXml,
				parts: ['containers'],
				write: async function moveIed1ToBusB(tx) {
					await tx.move(
						{ tagName: 'ConnectedAP', id: 'bus-a-ied1' },
						{ parent: { tagName: 'SubNetwork', id: 'bus-b' } },
					)
				},
			},
		// DS1 holds one entry and GC1 sends it
		'the only entry of DS1 deleted → the report is the preview (what goes with a data set)': {
			sourceXml: twoGooseDataSetsXml,
			parts: ['containers'],
			write: deleting([{ tagName: 'FCDA', id: 'ds1-entry' }]),
		},
		// XCBR1 is the only logical node of its type, which holds a DO type of its own
		'the only logical node of a type deleted → the report is the preview (unused types)': {
			sourceXml: logicalNodeWithOwnTypeXml,
			parts: ['types'],
			write: deleting([{ tagName: 'LN', id: 'ied1-xcbr1' }]),
		},
		// QA1 leaves S1 for S2: its terminal names L1, which stays in S1
		'QA1 moved to another substation → the report is the preview (what a move removes)': {
			sourceXml: twoSubstationsAndALineXml,
			parts: ['moves'],
			write: async function moveTheBreaker(tx) {
				await tx.any.move(
					{ tagName: 'ConductingEquipment', id: 'qa1' },
					{ parent: { tagName: 'Bay', id: 'b5' } },
				)
			},
		},
		// the breaker LNode is bound to P1's Q0XCBR2 and specified on S_IED's XCBR1
		"P1's breaker deleted → the report is the preview (the LNodes released)": {
			sourceXml: lnodesBoundToADeviceXml,
			parts: ['released'],
			write: deleting([{ tagName: 'LN', id: 'p1-breaker' }]),
		},
		// S1 has the fix engineering right and its values name P1's objects
		"P1 renamed P9, the fix S1's values naming P1 → the report is the preview (a step's writes kept in a fix IED)":
			{
				sourceXml: objectReferenceValuesReadByAFixIedXml,
				parts: ['fixedKept:objectReferenceValues'],
				write: async function renameP1(tx) {
					await tx.update({ tagName: 'IED', id: 'ied-p1' }, { attributes: { name: 'P9' } })
				},
			},
		// IED8 (full) and IED9 (fix) subscribe to IED7's breaker
		"IED7's breaker renamed XCBR2 → the report is the preview (the references a rename left in a fix IED)":
			{
				sourceXml: breakerSubscribedByAFullAndAFixIedXml,
				parts: ['fixedKept:renames'],
				write: async function renameTheBreaker(tx) {
					await tx.update({ tagName: 'LN', id: 'xcbr7' }, { attributes: { inst: '2' } })
				},
			},
		// B3's Labels keeps its English Label
		'one Label of two deleted → the report is the preview (nothing pruned)': {
			sourceXml: twoLanguagesXml,
			parts: [],
			write: deleting([{ tagName: 'Label', id: 'b3-fr' }]),
		},
		// creates, updates and deletes in one transaction: a Private added to B1 and its description written, its Label and
		// the only connected access point of Bus_A deleted
		'a mixed transaction → the report is the preview (the Labels, the Communication and the SubNetwork)':
			{
				sourceXml: labelsAndLoneSubNetworkXml,
				parts: ['containers'],
				write: async function writeAndDelete(tx) {
					await tx.addChild(
						{ tagName: 'Bay', id: 'b1' },
						{ tagName: 'Private', attributes: { type: 'tool' } },
					)
					await tx.update({ tagName: 'Bay', id: 'b1' }, { attributes: { desc: 'first bay' } })
					await tx.delete({ tagName: 'ConnectedAP', id: 'mm-ied1' })
					await tx.delete({ tagName: 'Label', id: 'zz-label' })
				},
			},
		// Protection and Control share the station bus; Control has the fix right
		'the station bus type and bit rate edited → the report is the preview (a stamp kept off a fix IED)':
			{
				sourceXml: fullAndFixIedsOnASubNetwork,
				parts: ['fixedKept:minRequestedScdFiles'],
				write: async function editTheStationBus(tx) {
					await tx.update(
						{ tagName: 'SubNetwork', id: 'station-bus' },
						{ attributes: { type: 'IP' } },
					)
					await tx.addChild(
						{ tagName: 'SubNetwork', id: 'station-bus' },
						{ tagName: 'BitRate', attributes: { unit: 'b/s', multiplier: 'M' }, value: '100' },
					)
				},
			},
		// Bus_A connects IED1 only, Bus_B IED2: a move, a create, an update and a delete in one transaction
		'a mixed transaction with a move → the report is the preview (Bus_A emptied by the move)': {
			sourceXml: twoSubNetworksXml,
			parts: ['containers'],
			write: async function moveWriteAndDelete(tx) {
				await tx.move(
					{ tagName: 'ConnectedAP', id: 'bus-a-ied1' },
					{ parent: { tagName: 'SubNetwork', id: 'bus-b' } },
				)
				await tx.addChild(
					{ tagName: 'SubNetwork', id: 'bus-b' },
					{ tagName: 'Private', attributes: { type: 'tool' } },
				)
				await tx.update(
					{ tagName: 'SubNetwork', id: 'bus-b' },
					{ attributes: { desc: 'station bus' } },
				)
				await tx.delete({ tagName: 'ConnectedAP', id: 'bus-b-ied2' })
			},
		},
	}

	async function act({ testCase, source }: SclTest.ActParams<ParityCase>): Promise<void> {
		const parity = await parityOf({ source, write: testCase.write })
		expect(partsOf({ report: parity.report })).toEqual(testCase.parts)
		expect(parity.report).toEqual(parity.preview)
		expect(parity.report).toEqual(parity.sameCallbackPreview)
		expect(parity.withReports).toEqual(parity.withoutReports)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// A transaction the commit refuses fails the prepare that asks for reports, with the commit's own error.
describe('the commit-prune report of a prepare - a transaction the commit refuses', () => {
	type RefusedCase = SclTest.BaseXmlTestCase & { write: Write; expected: string }

	const testCases: SclTest.TestCases<RefusedCase> = {
		// DS1 is a data set of LD1's LLN0: its control blocks name it within their own logical node
		'a data set moved to the LLN0 of another logical device → the prepare throws MOVE_NOT_FOLLOWED (SCL4003)':
			{
				sourceXml: anIedAndABayXml,
				write: async function moveDs1ToLd2(tx) {
					await tx.any.move(
						{ tagName: 'DataSet', id: 'ds1' },
						{ parent: { tagName: 'LN0', id: 'ld2-lln0' } },
					)
				},
				expected: 'MOVE_NOT_FOLLOWED SCL4003',
			},
	}

	async function act({ testCase, source }: SclTest.ActParams<RefusedCase>): Promise<void> {
		const refused = source.prepare(testCase.write, { reports: true }).then(
			function discardAndReport(prepared) {
				prepared.discard()
				return 'no error'
			},
			function errorOf(error: unknown) {
				const dialecteError = toDialecteError(error)
				return `${dialecteError?.key} ${dialecteError?.code}`
			},
		)
		await expect(refused).resolves.toBe(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

/**
 * The report of a prepare asking for reports against `commitPrune()` read last in a separate prepare's callback, and in
 * the same callback; the staged operations of a prepare with and without reports.
 */
async function parityOf(params: { source: Source; write: Write }): Promise<Parity> {
	const { source, write } = params
	const preview = await previewedApart({ source, write })

	let sameCallbackPreview: CommitPrune | undefined
	const reported = await source.prepare(
		async function writeThenPreview(tx) {
			await write(tx)
			sameCallbackPreview = await tx.cleanUp.commitPrune()
		},
		{ reports: true },
	)
	const report = readHookReport({ reports: reported.reports, key: COMMIT_PRUNE_REPORT })
	const withReports = describeOperations({ operations: reported.operations })
	reported.discard()

	const plain = await source.prepare(write)
	const withoutReports = describeOperations({ operations: plain.operations })
	plain.discard()

	return { report, preview, sameCallbackPreview, withReports, withoutReports }
}

/** `commitPrune()` read last in its own prepare, the transaction discarded. */
async function previewedApart(params: { source: Source; write: Write }): Promise<CommitPrune> {
	const { source, write } = params
	let preview: CommitPrune | undefined
	const prepared = await source.prepare(async function writeThenPreview(tx) {
		await write(tx)
		preview = await tx.cleanUp.commitPrune()
	})
	prepared.discard()
	if (!preview) throw new Error('no preview')
	return preview
}

/**
 * Each operation as `<status> <tag> <id> {<attributes>} [<children>]`, a record the prepare created named by its order
 * of creation: two prepares give their new records ids of their own.
 */
function describeOperations(params: { operations: ReadonlyArray<Scl.Operation> }): string[] {
	const created = new Map<string, string>()
	for (const operation of params.operations) {
		if (operation.status === 'created' && !created.has(operation.newRecord.id)) {
			created.set(operation.newRecord.id, `new-${created.size + 1}`)
		}
	}
	return params.operations.map(function describeOperation(operation) {
		const record = operation.status === 'deleted' ? operation.oldRecord : operation.newRecord
		const children = record.children.map((child) => created.get(child.id) ?? child.id).join(',')
		const attributes = record.attributes
			.map((attribute) => `${attribute.name}=${attribute.value}`)
			.join(' ')
		return `${operation.status} ${record.tagName} ${created.get(record.id) ?? record.id} {${attributes}} [${children}]`
	})
}

/** The parts of a report holding something: each list by its name, `fixedKept` by each step it names. */
function partsOf(params: { report: CommitPrune | undefined }): string[] {
	const { report } = params
	if (!report) return ['no report']
	const lists = (
		['containers', 'types', 'moves', 'released', 'refusals', 'normalised'] as const
	).filter((part) => report[part].length > 0)
	const steps = [...new Set(report.fixedKept.map((kept) => `fixedKept:${kept.step}`))]
	return [...lists, ...steps]
}

/** A write deleting each element, in order. */
function deleting(refs: readonly Scl.Ref<Scl.ElementsOf>[]): Write {
	return async function deleteEach(tx) {
		for (const ref of refs) await tx.delete(ref)
	}
}
