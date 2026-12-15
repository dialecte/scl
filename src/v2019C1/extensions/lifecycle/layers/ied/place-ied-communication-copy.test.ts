import { bindConnections } from './bind-connections'
import {
	describeIedCommunication,
	placeIedCommunication,
	readCommunicationOf,
	readSourceSubNetworks,
} from './place-ied-communication'

import { describe, expect } from 'vitest'

import { finalizeClonedIdentity } from '@/v2019C1/extensions/lifecycle/cross-cutting/finalize-cloned-identity'
import { readDiffPolicy } from '@/v2019C1/extensions/lifecycle/engine/diff-policy'
import { deep } from '@/v2019C1/extensions/lifecycle/transplant/transaction'
import { ALL_XMLNS_NAMESPACES, CUSTOM_RECORD_ID_ATTRIBUTE, runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { CopySource } from '@/v2019C1/extensions/lifecycle/copy/copy.types'
import type { DiffNode } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'

const id = CUSTOM_RECORD_ID_ATTRIBUTE
const ns = ALL_XMLNS_NAMESPACES

const P2 = { tagName: 'IED', id: 'p2' } as const satisfies Scl.Ref<'IED'>
const PROJECT = { tagName: 'SCL', id: 'project' } as const satisfies Scl.Ref<'SCL'>
const TARGET = { tagName: 'SCL', id: 'target' } as const satisfies Scl.Ref<'SCL'>

/** P2 on N1 (an address) and on N2 (its GSE gcb1 with an address); P2's one access point AP1. */
const p2OnTwoSubnetworks = /* xml */ `
	<SCL ${ns} ${id}="project">
		<Communication>
			<SubNetwork name="N1" type="8-MMS" uuid="a0000000-0000-4000-8000-000000000001">
				<ConnectedAP iedName="P2" apName="AP1" apUuid="a0000000-0000-4000-8000-000000000011">
					<Address>
						<P type="IP">10.0.0.2</P>
					</Address>
				</ConnectedAP>
			</SubNetwork>
			<SubNetwork name="N2" type="8-MMS" uuid="a0000000-0000-4000-8000-000000000002">
				<ConnectedAP iedName="P2" apName="AP1" apUuid="a0000000-0000-4000-8000-000000000011">
					<GSE ldInst="LD0" cbName="gcb1" cbUuid="a0000000-0000-4000-8000-000000000014">
						<Address>
							<P type="MAC-Address">01-0C-CD-01-00-01</P>
						</Address>
					</GSE>
				</ConnectedAP>
			</SubNetwork>
		</Communication>
		<IED name="P2" uuid="a0000000-0000-4000-8000-000000000010" ${id}="p2">
			<AccessPoint name="AP1" uuid="a0000000-0000-4000-8000-000000000011">
				<Server>
					<Authentication/>
					<LDevice inst="LD0" uuid="a0000000-0000-4000-8000-000000000012">
						<LN0 lnClass="LLN0" inst="" lnType="LLN0_T" uuid="a0000000-0000-4000-8000-000000000013">
							<GSEControl name="gcb1" appID="gcb1" uuid="a0000000-0000-4000-8000-000000000014"/>
						</LN0>
					</LDevice>
				</Server>
			</AccessPoint>
		</IED>
		<DataTypeTemplates>
			<LNodeType id="LLN0_T" lnClass="LLN0">
				<DO name="Beh" type="ENS_T"/>
			</LNodeType>
			<DOType id="ENS_T" cdc="ENS">
				<DA name="stVal" fc="ST" bType="INT32"/>
			</DOType>
		</DataTypeTemplates>
	</SCL>
`

/** P2 on N1 alone: the same N1 and the same IED P2 as the project's. */
const p2OnOneSubnetwork = /* xml */ `
	<SCL ${ns} ${id}="project">
		<Communication>
			<SubNetwork name="N1" type="8-MMS" uuid="a0000000-0000-4000-8000-000000000001">
				<ConnectedAP iedName="P2" apName="AP1" apUuid="a0000000-0000-4000-8000-000000000011"/>
			</SubNetwork>
		</Communication>
		<IED name="P2" uuid="a0000000-0000-4000-8000-000000000010" ${id}="p2">
			<AccessPoint name="AP1" uuid="a0000000-0000-4000-8000-000000000011">
				<Server>
					<Authentication/>
					<LDevice inst="LD0" uuid="a0000000-0000-4000-8000-000000000012">
						<LN0 lnClass="LLN0" inst="" lnType="LLN0_T" uuid="a0000000-0000-4000-8000-000000000013"/>
					</LDevice>
				</Server>
			</AccessPoint>
		</IED>
		<DataTypeTemplates>
			<LNodeType id="LLN0_T" lnClass="LLN0">
				<DO name="Beh" type="ENS_T"/>
			</LNodeType>
			<DOType id="ENS_T" cdc="ENS">
				<DA name="stVal" fc="ST" bType="INT32"/>
			</DOType>
		</DataTypeTemplates>
	</SCL>
`

/** A document already holding P2 (the same IED and access point uuids) on the same N1, a second IED P3 beside it. */
const anotherDocumentHoldingP2 = /* xml */ `
	<SCL ${ns} ${id}="target">
		<Communication>
			<SubNetwork name="N1" type="8-MMS" uuid="a0000000-0000-4000-8000-000000000001">
				<ConnectedAP iedName="P2" apName="AP1" apUuid="a0000000-0000-4000-8000-000000000011"/>
			</SubNetwork>
		</Communication>
		<IED name="P2" uuid="a0000000-0000-4000-8000-000000000010" ${id}="target-p2">
			<AccessPoint name="AP1" uuid="a0000000-0000-4000-8000-000000000011">
				<Server>
					<Authentication/>
					<LDevice inst="LD0" uuid="a0000000-0000-4000-8000-000000000012">
						<LN0 lnClass="LLN0" inst="" lnType="LLN0_T" uuid="a0000000-0000-4000-8000-000000000013"/>
					</LDevice>
				</Server>
			</AccessPoint>
		</IED>
		<DataTypeTemplates>
			<LNodeType id="LLN0_T" lnClass="LLN0">
				<DO name="Beh" type="ENS_T"/>
			</LNodeType>
			<DOType id="ENS_T" cdc="ENS">
				<DA name="stVal" fc="ST" bType="INT32"/>
			</DOType>
		</DataTypeTemplates>
	</SCL>
`

/** A document with an IED P3 and no Communication. */
const anotherDocumentWithoutCommunication = /* xml */ `
	<SCL ${ns} ${id}="target">
		<IED name="P3" uuid="a0000000-0000-4000-8000-000000000030" ${id}="target-p3">
			<AccessPoint name="AP1" uuid="a0000000-0000-4000-8000-000000000031">
				<Server>
					<Authentication/>
					<LDevice inst="LD0" uuid="a0000000-0000-4000-8000-000000000032">
						<LN0 lnClass="LLN0" inst="" lnType="LLN0_T" uuid="a0000000-0000-4000-8000-000000000033"/>
					</LDevice>
				</Server>
			</AccessPoint>
		</IED>
		<DataTypeTemplates>
			<LNodeType id="LLN0_T" lnClass="LLN0">
				<DO name="Beh" type="ENS_T"/>
			</LNodeType>
			<DOType id="ENS_T" cdc="ENS">
				<DA name="stVal" fc="ST" bType="INT32"/>
			</DOType>
		</DataTypeTemplates>
	</SCL>
`

type CopiedCase = SclTest.BaseXmlTestCase & {
	/** The document the copy is read from, when not the one it is written in. */
	targetXml?: string
}

/** The copy of the IED the way a placement writes it: the IED cloned under its new name, then its connections. */
async function copyP2AsP2One(params: {
	testCase: CopiedCase
	source: Scl.Document
	target?: Scl.Document
}): Promise<void> {
	const { testCase, source, target } = params
	const copySource: CopySource = testCase.targetXml ? 'other-document' : 'same-document'
	const written = target ?? source
	const anchor = target ? TARGET : PROJECT
	// the source Communication read once, as the placement's callers read it
	const description = await readCommunicationOf(source.query, { iedRef: P2 })
	const sourceSubNetworks = await readSourceSubNetworks(source.query, {
		descriptions: [description],
	})
	await written.transaction(async function placeTheCopy(tx) {
		const placed = await deep(tx, {
			sourceQuery: source.query,
			ref: P2,
			targetParent: anchor,
			withTypes: false,
			attributes: new Map([[P2.id, { name: 'P2_1' }]]),
		})
		const connections = await placeIedCommunication(tx, {
			sourceQuery: source.query,
			iedRef: P2,
			anchor,
			matchKey: 'uuid',
			iedName: 'P2_1',
			copySource,
			description,
			sourceSubNetworks,
		})
		const cloneMappings = [...placed.cloneMappings, ...connections.cloneMappings]
		await finalizeClonedIdentity(tx, {
			cloneMappings,
			redirectMappings: connections.redirectMappings,
			mode: 'copy',
		})
		await bindConnections(tx, {
			ied: { tagName: 'IED', id: placed.record.id },
			cloneMappings: connections.cloneMappings,
		})
	})
}

function boundConnection(subnetwork: string, iedName: string): string {
	return `//default:SubNetwork[@name="${subnetwork}"]/default:ConnectedAP[@iedName="${iedName}"][@apName="AP1"][@apUuid = //default:IED[@name="${iedName}"]/default:AccessPoint[@name="AP1"]/@uuid]`
}

// The copy of an IED inside its own document: its connections are new ones named for the copy, one per subnetwork its
// access point is on, each naming the copy's access point; the source's connections keep naming the source.
describe('placeIedCommunication - an IED copied inside its document', () => {
	const testCases: SclTest.TestCases<CopiedCase> = {
		// P2 is on N1 and N2; the copy P2_1 is cloned beside it
		'P2 copied as P2_1 on two subnetworks → a ConnectedAP P2_1 on N1 and on N2, each bound to the copy’s AP1, P2’s own untouched':
			{
				sourceXml: p2OnTwoSubnetworks,
				expectedQueries: [
					boundConnection('N1', 'P2_1'),
					boundConnection('N2', 'P2_1'),
					'//default:SubNetwork[@name="N2"]/default:ConnectedAP[@iedName="P2_1"]/default:GSE[@cbName="gcb1"][@cbUuid = //default:IED[@name="P2_1"]//default:GSEControl[@name="gcb1"]/@uuid]',
					'//default:SubNetwork[@name="N1"]/default:ConnectedAP[@iedName="P2"][@apUuid="a0000000-0000-4000-8000-000000000011"]',
					'//default:SubNetwork[@name="N2"]/default:ConnectedAP[@iedName="P2"]/default:GSE[@cbUuid="a0000000-0000-4000-8000-000000000014"]',
				],
				unexpectedQueries: [
					'//default:ConnectedAP[@iedName="P2_1"][@apUuid = "a0000000-0000-4000-8000-000000000011"]',
				],
			},
		// P2 is on N1 alone
		'P2 copied as P2_1 on one subnetwork → one ConnectedAP P2_1, no apUuid left empty or naming the source’s AP1':
			{
				sourceXml: p2OnOneSubnetwork,
				expectedQueries: [boundConnection('N1', 'P2_1')],
				unexpectedQueries: [
					'//default:ConnectedAP[@apUuid=""]',
					'//default:ConnectedAP[@iedName="P2_1"][@apUuid="a0000000-0000-4000-8000-000000000011"]',
					'//default:ConnectedAP[@iedName="P2"][not(@apUuid="a0000000-0000-4000-8000-000000000011")]',
				],
			},
	}

	async function act({
		testCase,
		source,
	}: SclTest.ActParams<CopiedCase>): Promise<SclTest.ActResult> {
		await copyP2AsP2One({ testCase, source })
		return { assertOn: 'source' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// The copy of an IED from another document: the target may hold the same IED (the same access point uuid) with its
// own connection; the copy still gets connections of its own, named for it and bound to its access point.
describe('placeIedCommunication - an IED copied from another document', () => {
	const testCases: SclTest.TestCases<CopiedCase> = {
		// the target holds P2 (the same AP1 uuid) on the same N1
		'P2 copied as P2_1 into a document holding P2 on the same N1 → a ConnectedAP P2_1 on N1 bound to the copy’s AP1, P2’s own untouched':
			{
				sourceXml: p2OnOneSubnetwork,
				targetXml: anotherDocumentHoldingP2,
				expectedQueries: [
					boundConnection('N1', 'P2_1'),
					'//default:SubNetwork[@name="N1"]/default:ConnectedAP[@iedName="P2"][@apUuid="a0000000-0000-4000-8000-000000000011"]',
				],
				unexpectedQueries: [
					'//default:ConnectedAP[@apUuid=""]',
					'//default:ConnectedAP[@iedName="P2_1"][@apUuid="a0000000-0000-4000-8000-000000000011"]',
				],
			},
		// the target has no Communication: the source's is copied holding only what P2 is on
		'P2 copied as P2_1 into a document without Communication → a Communication holding N1 and N2 with only ConnectedAP P2_1, bound':
			{
				sourceXml: p2OnTwoSubnetworks,
				targetXml: anotherDocumentWithoutCommunication,
				expectedQueries: [
					boundConnection('N1', 'P2_1'),
					boundConnection('N2', 'P2_1'),
					'//default:Communication/default:SubNetwork[@name="N2"]/default:ConnectedAP[@iedName="P2_1"]/default:GSE[@cbName="gcb1"]',
				],
				unexpectedQueries: [
					'//default:ConnectedAP[@iedName="P2"]',
					'//default:ConnectedAP[@apUuid=""]',
				],
			},
	}

	async function act({
		testCase,
		source,
		target,
	}: SclTest.ActParams<CopiedCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		await copyP2AsP2One({ testCase, source, target })
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

function addedConnectedAps(root: DiffNode): DiffNode[] {
	const own = root.change === 'added' && root.tagName === 'ConnectedAP' ? [root] : []
	return [...own, ...root.children.flatMap(addedConnectedAps)]
}

// What the copy's connections are reported as: one added ConnectedAP per subnetwork the access point is on, none of the
// source's own, and no reference told as left out.
describe('describeIedCommunication - an IED copied inside its document', () => {
	type DescribedCase = SclTest.BaseXmlTestCase & { expectedAdded: number }

	const testCases: SclTest.TestCases<DescribedCase> = {
		// P2 is on N1 and N2
		'P2 described as P2_1 on two subnetworks → two added ConnectedAP, no reference left out': {
			sourceXml: p2OnTwoSubnetworks,
			expectedAdded: 2,
			expectedQueries: ['//default:SubNetwork[@name="N2"]'],
		},
		// P2 is on N1 alone
		'P2 described as P2_1 on one subnetwork → one added ConnectedAP, no reference left out': {
			sourceXml: p2OnOneSubnetwork,
			expectedAdded: 1,
			expectedQueries: ['//default:SubNetwork[@name="N1"]'],
		},
	}

	async function act({
		testCase,
		source,
	}: SclTest.ActParams<DescribedCase>): Promise<SclTest.ActResult> {
		// the source Communication read once, as the placement's callers read it
		const description = await readCommunicationOf(source.query, { iedRef: P2 })
		const sourceSubNetworks = await readSourceSubNetworks(source.query, {
			descriptions: [description],
		})
		const described = await describeIedCommunication(source.query, {
			sourceQuery: source.query,
			iedRef: P2,
			anchor: PROJECT,
			matchKey: 'uuid',
			iedName: 'P2_1',
			copySource: 'same-document',
			diffPolicy: readDiffPolicy({ copySource: 'same-document' }),
			description,
			sourceSubNetworks,
		})
		expect(described ? addedConnectedAps(described.root) : []).toHaveLength(testCase.expectedAdded)
		expect(described?.referencesNotPlaced ?? []).toEqual([])
		return { assertOn: 'source' }
	}

	runSclTestCases.withExport({ testCases, act })
})
