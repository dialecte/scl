import { applyCopy, applyCopyFrom, reportCopy } from './copy-helpers'
import iedsXml from './fixtures/ieds-to-copy.scd.xml?raw'
import withoutCommunicationXml from './fixtures/scd-without-communication.xml?raw'
import { iedCopyOf, iedNamed } from './ied-copy-helpers'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { SclTest } from '@/v2019C1/test'

// ieds-to-copy.scd.xml: P2's one access point AP1 is on N1 (an address, its SV block smv1 with an address) and on N2 (its
// GSE gcb1 with an address); P1, P6..P9 sit on N1 / N2 too. scd-without-communication.xml holds an IED P3 and no
// Communication.

const P2_COPY = iedNamed('P2_1')

/** The connection of an IED on a subnetwork, bound to the access point of the IED of the same name. */
function connectionOf(params: { subnetwork: string; ied: string }): string {
	const { subnetwork, ied } = params
	return `//default:SubNetwork[@name="${subnetwork}"]/default:ConnectedAP[@iedName="${ied}"][@apName="AP1"][@apUuid = ${iedNamed(ied)}/default:AccessPoint[@name="AP1"]/@uuid]`
}

// The copy of an IED is on every subnetwork the original is on, under its own name, bound to its own access point, its
// control blocks' GSE and SMV under the connection of their subnetwork; no address is written, the original's connections
// are not touched.
describe('ied copy - the connections written', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		// P2 beside itself
		'P2 beside itself → a ConnectedAP P2_1 on N1 and on N2, each bound to the copy’s AP1': {
			sourceXml: iedsXml,
			expectedQueries: [
				connectionOf({ subnetwork: 'N1', ied: 'P2_1' }),
				connectionOf({ subnetwork: 'N2', ied: 'P2_1' }),
				connectionOf({ subnetwork: 'N1', ied: 'P2' }),
				connectionOf({ subnetwork: 'N2', ied: 'P2' }),
			],
			unexpectedQueries: [
				'//default:ConnectedAP[@iedName="P2_1"][not(@apUuid)]',
				'//default:ConnectedAP[@apUuid=""]',
			],
		},
		// P2 beside itself
		'P2 beside itself → no address under the copy’s connections, GSE and SMV; the original’s kept':
			{
				sourceXml: iedsXml,
				expectedQueries: [
					'//default:ConnectedAP[@iedName="P2_1"]/default:GSE[@cbName="gcb1"]',
					'//default:ConnectedAP[@iedName="P2_1"]/default:SMV[@cbName="smv1"]',
					'//default:ConnectedAP[@iedName="P2"]/default:Address/default:P[@type="IP"]',
					'//default:ConnectedAP[@iedName="P2"]/default:GSE/default:Address',
					'//default:ConnectedAP[@iedName="P2"]/default:SMV/default:Address',
				],
				unexpectedQueries: [
					'//default:ConnectedAP[@iedName="P2_1"]/default:Address',
					'//default:ConnectedAP[@iedName="P2_1"]/default:GSE/default:Address',
					'//default:ConnectedAP[@iedName="P2_1"]/default:SMV/default:Address',
				],
			},
		// P2's AP1 is on N1 and N2, the GSE of gcb1 under N2, the SMV of smv1 under N1
		'P2 beside itself → the GSE lands under the copy’s N2 connection, the SMV under its N1 one, each naming the copy’s block':
			{
				sourceXml: iedsXml,
				expectedQueries: [
					`//default:SubNetwork[@name="N2"]/default:ConnectedAP[@iedName="P2_1"]/default:GSE[@cbName="gcb1"][@cbUuid = ${P2_COPY}//default:GSEControl[@name="gcb1"]/@uuid]`,
					`//default:SubNetwork[@name="N1"]/default:ConnectedAP[@iedName="P2_1"]/default:SMV[@cbName="smv1"][@cbUuid = ${P2_COPY}//default:SampledValueControl[@name="smv1"]/@uuid]`,
				],
				unexpectedQueries: [
					'//default:SubNetwork[@name="N1"]/default:ConnectedAP[@iedName="P2_1"]/default:GSE',
					'//default:SubNetwork[@name="N2"]/default:ConnectedAP[@iedName="P2_1"]/default:SMV',
				],
			},
		// P2 beside itself
		'P2 beside itself → the connections of the other IEDs on N1 and N2 unchanged': {
			sourceXml: iedsXml,
			expectedQueries: [
				connectionOf({ subnetwork: 'N1', ied: 'P1' }),
				connectionOf({ subnetwork: 'N2', ied: 'P9' }),
			],
			unexpectedQueries: ['//default:ConnectedAP[@iedName="P1_1" or @iedName="P9_1"]'],
		},
	}

	async function act({
		source,
	}: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<SclTest.ActResult> {
		await expect(applyCopy({ document: source, copy: iedCopyOf('p2') })).resolves.toBe('committed')
		return { assertOn: 'source' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// The copy of the IED beside itself stays on the subnetworks it is on: nothing to choose, no mapping row.
describe('ied copy - the subnetworks of a copy inside its document', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		// P2 is on N1 and N2, both in its own document
		'P2 beside itself → the report lists no SubNetwork mapping': { sourceXml: iedsXml },
	}

	async function act({ source }: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<void> {
		const reported = reportCopy({ document: source, copy: iedCopyOf('p2') }).then(
			function summarize(report) {
				return {
					groups: report.instances.length,
					subnetworks: report.mappings.filter((mapping) => mapping.tagName === 'SubNetwork'),
					waiting: report.instances.some((instance) =>
						instance.groups.some((group) => group.requiresDecision),
					),
				}
			},
		)
		await expect(reported).resolves.toEqual({ groups: 1, subnetworks: [], waiting: false })
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// A project without Communication takes the one of the source, holding only the subnetworks the IED is on and only its
// connections.
describe('ied copy - into a document without Communication', () => {
	type TargetCase = SclTest.BaseXmlTestCase & { targetXml: string }

	const testCases: SclTest.TestCases<TargetCase> = {
		// P2 into a document without Communication
		'P2 into a document without Communication → a Communication holding N1 and N2, only the connections of P2 (its name free), bound, no address':
			{
				sourceXml: iedsXml,
				targetXml: withoutCommunicationXml,
				expectedQueries: [
					connectionOf({ subnetwork: 'N1', ied: 'P2' }),
					connectionOf({ subnetwork: 'N2', ied: 'P2' }),
					'//default:Communication/default:SubNetwork[@name="N2"]/default:ConnectedAP/default:GSE[@cbName="gcb1"]',
				],
				unexpectedQueries: [
					'//default:ConnectedAP[@iedName!="P2"]',
					'//default:ConnectedAP[@apUuid=""]',
					'//default:Communication//default:Address',
				],
			},
	}

	async function act({
		source,
		target,
	}: SclTest.ActParams<TargetCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		await expect(
			applyCopyFrom({
				target,
				sourceQuery: source.query,
				copy: { ...iedCopyOf('p2'), anchor: { tagName: 'SCL', id: 'target' } },
			}),
		).resolves.toBe('committed')
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})
