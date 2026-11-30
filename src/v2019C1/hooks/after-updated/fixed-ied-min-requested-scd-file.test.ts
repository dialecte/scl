import { describe } from 'vitest'

import { ALL_XMLNS_NAMESPACES, CUSTOM_RECORD_ID_ATTRIBUTE, runSclTestCases } from '@/v2019C1/test'

import type { Config } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test/hydrated-test.types'
import type * as Core from '@dialecte/core'

const id = CUSTOM_RECORD_ID_ATTRIBUTE
const ns = ALL_XMLNS_NAMESPACES

const projectUuid = '11111111-2222-3333-4444-555555555555'

// Protection (full right) and Control (fix right, another project's) on one subnetwork, neither stamped yet
const fullAndFixIedsOnOneSubNetwork = /* xml */ `
	<SCL ${ns} ${id}="root">
		<Header ${id}="header" id="Project" uuid="${projectUuid}" version="2" revision="B" />
		<Communication ${id}="communication">
			<SubNetwork ${id}="station-bus" name="StationBus" type="8-MMS">
				<BitRate ${id}="station-bus-bitrate" unit="b/s" multiplier="M">100</BitRate>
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

// An IED with the fix engineering right is never written: the stamp of the current SCD that an edit of its subnetwork
// brings is left out of it, and written in an IED with the full right as before.
describe('afterUpdated - MinRequestedSCDFile left out of an IED with the fix engineering right', () => {
	type TestCase = SclTest.BaseXmlTestCase & {
		act: (document: Core.Document<Config>) => Promise<void>
	}

	const testCases: SclTest.TestCases<TestCase> = {
		'the subnetwork type updated → the full Protection stamped, the fix Control left without MinRequestedSCDFiles':
			{
				sourceXml: fullAndFixIedsOnOneSubNetwork,
				act: async (document) => {
					await document.transaction(async (tx) => {
						await tx.update(
							{ tagName: 'SubNetwork', id: 'station-bus' },
							{ attributes: { type: 'IP' } },
						)
					})
				},
				expectedQueries: [
					`//default:IED[@name="Protection"]/default:MinRequestedSCDFiles/default:MinRequestedSCDFile[@fileUuid="${projectUuid}"]`,
				],
				unexpectedQueries: ['//default:IED[@name="Control"]/default:MinRequestedSCDFiles'],
			},
		'the subnetwork bit rate updated → the full Protection stamped, the fix Control left without MinRequestedSCDFiles':
			{
				sourceXml: fullAndFixIedsOnOneSubNetwork,
				act: async (document) => {
					await document.transaction(async (tx) => {
						await tx.update({ tagName: 'BitRate', id: 'station-bus-bitrate' }, { value: '1000' })
					})
				},
				expectedQueries: [
					`//default:IED[@name="Protection"]/default:MinRequestedSCDFiles/default:MinRequestedSCDFile[@fileUuid="${projectUuid}"]`,
				],
				unexpectedQueries: ['//default:IED[@name="Control"]/default:MinRequestedSCDFiles'],
			},
	}

	async function act({
		testCase,
		source,
	}: SclTest.ActParams<TestCase>): Promise<SclTest.ActResult> {
		await testCase.act(source)
		return { assertOn: 'source' }
	}

	runSclTestCases.withExport({ testCases, act })
})
