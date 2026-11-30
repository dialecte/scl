import { describe, expect } from 'vitest'

import { ALL_XMLNS_NAMESPACES, CUSTOM_RECORD_ID_ATTRIBUTE, runSclTestCases } from '@/v2019C1/test'

import type { SclTest } from '@/v2019C1/test/hydrated-test.types'

const id = CUSTOM_RECORD_ID_ATTRIBUTE
const ns = ALL_XMLNS_NAMESPACES

// Protection (full right) and Control (fix right, another project's) on one subnetwork, neither stamped yet
const fullAndFixIedsOnOneSubNetwork = /* xml */ `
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

// The stamp left out of a fix IED leaves no record of it in the store: neither its wrapper nor its entry, whose parent
// would never exist.
describe('afterUpdated - MinRequestedSCDFile left out of a fix IED leaves nothing in the store', () => {
	const testCases: SclTest.TestCases = {
		'the subnetwork type updated → one MinRequestedSCDFiles and one MinRequestedSCDFile stored, both under the full Protection':
			{ sourceXml: fullAndFixIedsOnOneSubNetwork },
	}

	async function act({ source }: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<void> {
		await source.transaction(async function editSubNetwork(tx) {
			await tx.update({ tagName: 'SubNetwork', id: 'station-bus' }, { attributes: { type: 'IP' } })
		})
		const wrappers = await source.query.getRecordsByTagName('MinRequestedSCDFiles')
		const entries = await source.query.getRecordsByTagName('MinRequestedSCDFile')
		expect(wrappers.map((wrapper) => wrapper.parent?.id)).toEqual(['protection'])
		expect(entries.map((entry) => entry.parent?.id)).toEqual([wrappers[0]?.id])
	}

	runSclTestCases.withoutExport({ testCases, act })
})
