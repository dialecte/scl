import { describe, expect } from 'vitest'

import { ALL_XMLNS_NAMESPACES, CUSTOM_RECORD_ID_ATTRIBUTE, runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test/hydrated-test.types'

const id = CUSTOM_RECORD_ID_ATTRIBUTE
const ns = ALL_XMLNS_NAMESPACES

// Protection (full right) and Control (fix right, another project's) on one subnetwork, neither stamped yet; Relay
// (fix right, another project's) on another subnetwork; each subnetwork with its bit rate
const fullAndFixIedsOnSubNetworks = /* xml */ `
	<SCL ${ns} ${id}="root">
		<Header ${id}="header" id="Project" uuid="11111111-2222-3333-4444-555555555555" version="2" revision="B" />
		<Communication ${id}="communication">
			<SubNetwork ${id}="station-bus" name="StationBus" type="8-MMS">
				<BitRate ${id}="station-bus-bit-rate" unit="b/s" multiplier="M">100</BitRate>
				<ConnectedAP ${id}="protection-connected-ap" iedName="Protection" apName="AP1" />
				<ConnectedAP ${id}="control-connected-ap" iedName="Control" apName="AP1" />
			</SubNetwork>
			<SubNetwork ${id}="process-bus" name="ProcessBus" type="8-MMS">
				<BitRate ${id}="process-bus-bit-rate" unit="b/s" multiplier="M">100</BitRate>
				<ConnectedAP ${id}="relay-connected-ap" iedName="Relay" apName="AP1" />
			</SubNetwork>
		</Communication>
		<IED ${id}="protection" name="Protection">
			<AccessPoint ${id}="protection-access-point" name="AP1" />
		</IED>
		<IED ${id}="control" name="Control" engRight="fix" owner="OtherProject">
			<AccessPoint ${id}="control-access-point" name="AP1" />
		</IED>
		<IED ${id}="relay" name="Relay" engRight="fix" owner="OtherProject">
			<AccessPoint ${id}="relay-access-point" name="AP1" />
		</IED>
	</SCL>
`

// A delete in the communication section stamps the IEDs it concerns: the stamp left out of a fix IED is listed by the
// preview, one entry per fix IED, read from the deleted records themselves. The deletes are the subnetworks' own:
// Control's and Relay's ConnectedAPs are the other project's addresses, which this project does not write.
describe('tx.cleanUp.commitPrune - the SCD stamps a delete left out of a fix IED are listed', () => {
	type TestCase = SclTest.BaseXmlTestCase & {
		write: (tx: Scl.Transaction) => Promise<void>
		kept: string[]
	}

	const testCases: SclTest.TestCases<TestCase> = {
		"the station bus's bit rate deleted → Control listed once, Relay not": {
			sourceXml: fullAndFixIedsOnSubNetworks,
			write: async (tx) => {
				await tx.delete({ tagName: 'BitRate', id: 'station-bus-bit-rate' })
			},
			kept: ['minRequestedScdFiles IED control in IED Control updated'],
		},
		"the process bus's bit rate deleted → Relay listed": {
			sourceXml: fullAndFixIedsOnSubNetworks,
			write: async (tx) => {
				await tx.delete({ tagName: 'BitRate', id: 'process-bus-bit-rate' })
			},
			kept: ['minRequestedScdFiles IED relay in IED Relay updated'],
		},
	}

	async function act({ testCase, source }: SclTest.ActParams<TestCase>): Promise<void> {
		let kept: string[] = []
		await source.transaction(async function preview(tx) {
			await testCase.write(tx)
			const preview = await tx.cleanUp.commitPrune()
			kept = preview.fixedKept.map(
				(write) =>
					`${write.step} ${write.record.tagName} ${write.record.id} in IED ${write.ied.name} ${write.status}`,
			)
		})
		expect(kept).toEqual(testCase.kept)
	}

	runSclTestCases.withoutExport({ testCases, act })
})
