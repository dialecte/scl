import { describe } from 'vitest'

import { ALL_XMLNS_NAMESPACES, CUSTOM_RECORD_ID_ATTRIBUTE, runSclTestCases } from '@/v2019C1/test'

import type { SclTest } from '@/v2019C1/test/hydrated-test.types'

const id = CUSTOM_RECORD_ID_ATTRIBUTE
const ns = ALL_XMLNS_NAMESPACES

// P1 publishes; P2 (full right) and P3 (engRight fix, another project's) each read a logical node P1 does not hold
// with an ExtRef naming P1 by its names only: no uuid, so only the rename of P1 by name reaches them
const namesOnlyReferencesFromAFullAndAFixIed = /* xml */ `
	<SCL ${ns} ${id}="root">
		<IED ${id}="p1" name="P1">
			<AccessPoint ${id}="p1-ap" name="AP1" uuid="p1-ap-uuid">
				<Server ${id}="p1-server">
					<LDevice ${id}="p1-ld" inst="LD0" uuid="p1-ld-uuid">
						<LN0 ${id}="p1-lln0" lnClass="LLN0" inst="" lnType="LLN0_T" uuid="p1-lln0-uuid"/>
					</LDevice>
				</Server>
			</AccessPoint>
		</IED>
		<IED ${id}="p2" name="P2">
			<AccessPoint ${id}="p2-ap" name="AP1" uuid="p2-ap-uuid">
				<Server ${id}="p2-server">
					<LDevice ${id}="p2-ld" inst="LD0" uuid="p2-ld-uuid">
						<LN0 ${id}="p2-lln0" lnClass="LLN0" inst="" lnType="LLN0_T" uuid="p2-lln0-uuid">
							<Inputs ${id}="p2-inputs">
								<ExtRef ${id}="p2-names-only" iedName="P1" ldInst="LD0" prefix="Q0" lnClass="XCBR" lnInst="9" doName="Pos" intAddr="Pos"/>
							</Inputs>
						</LN0>
					</LDevice>
				</Server>
			</AccessPoint>
		</IED>
		<IED ${id}="p3" name="P3" engRight="fix" owner="OtherProject">
			<AccessPoint ${id}="p3-ap" name="AP1" uuid="p3-ap-uuid">
				<Server ${id}="p3-server">
					<LDevice ${id}="p3-ld" inst="LD0" uuid="p3-ld-uuid">
						<LN0 ${id}="p3-lln0" lnClass="LLN0" inst="" lnType="LLN0_T" uuid="p3-lln0-uuid">
							<Inputs ${id}="p3-inputs">
								<ExtRef ${id}="p3-names-only" iedName="P1" ldInst="LD0" prefix="Q0" lnClass="XCBR" lnInst="9" doName="Pos" intAddr="Pos"/>
							</Inputs>
						</LN0>
					</LDevice>
				</Server>
			</AccessPoint>
		</IED>
	</SCL>
`

// An IED with the fix engineering right is never written: the IED name a rename brings to a reference naming the IED by
// its names only is left out of a fix IED, and written in an IED with the full right as before.
describe('rename of an IED - a names-only reference inside a fix IED keeps the former name', () => {
	const testCases: SclTest.TestCases = {
		"P1 renamed P9 → the full P2's input names P9, the fix P3's input still P1": {
			sourceXml: namesOnlyReferencesFromAFullAndAFixIed,
			expectedQueries: [
				'//default:IED[@name="P2"]//default:ExtRef[@iedName="P9"][@lnInst="9"]',
				'//default:IED[@name="P3"]//default:ExtRef[@iedName="P1"][@lnInst="9"]',
			],
		},
	}

	async function act({
		source,
	}: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<SclTest.ActResult> {
		await source.transaction(async function renameP1(tx) {
			await tx.update({ tagName: 'IED', id: 'p1' }, { attributes: { name: 'P9' } })
		})
		return { assertOn: 'source' }
	}

	runSclTestCases.withExport({ testCases, act })
})
