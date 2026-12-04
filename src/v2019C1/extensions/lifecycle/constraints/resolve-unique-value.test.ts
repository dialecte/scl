import { readConstraintScope } from './find-constraint-violation'
import { findUniqueValueInScope } from './resolve-unique-value'

import { describe, expect } from 'vitest'

import { ALL_XMLNS_NAMESPACES, CUSTOM_RECORD_ID_ATTRIBUTE, runSclTestCases } from '@/v2019C1/test'

import type { SclTest } from '@/v2019C1/test'
import type * as Core from '@dialecte/core'

const id = CUSTOM_RECORD_ID_ATTRIBUTE
const ns = ALL_XMLNS_NAMESPACES
const SCL_NAMESPACE = 'http://www.iec.ch/61850/2003/SCL'

/** A subnetwork with X's connection, described "Bus", and Y's, described "Main", each naming its access point by uuid. */
const subnetworkXml = /* xml */ `
	<SCL ${ns} ${id}="root">
		<Communication ${id}="communication">
			<SubNetwork name="StationBus" ${id}="subnetwork">
				<ConnectedAP iedName="X" apName="AP1" apUuid="e0000000-0000-4000-8000-000000000011" desc="Bus" ${id}="connection-x"/>
				<ConnectedAP iedName="Y" apName="AP1" apUuid="e0000000-0000-4000-8000-000000000012" desc="Main" ${id}="connection-y"/>
			</SubNetwork>
		</Communication>
		<IED name="X" uuid="e0000000-0000-4000-8000-000000000001" ${id}="ied-x">
			<AccessPoint name="AP1" uuid="e0000000-0000-4000-8000-000000000011" ${id}="access-point-x"/>
		</IED>
		<IED name="Y" uuid="e0000000-0000-4000-8000-000000000002" ${id}="ied-y">
			<AccessPoint name="AP1" uuid="e0000000-0000-4000-8000-000000000012" ${id}="access-point-y"/>
		</IED>
		<IED name="Z" uuid="e0000000-0000-4000-8000-000000000003" ${id}="ied-z">
			<AccessPoint name="AP1" uuid="e0000000-0000-4000-8000-000000000013" ${id}="access-point-z"/>
		</IED>
	</SCL>
`

/**
 * A key on the description of the subnetwork's connections, after the definition's key on their names: no tag of the
 * definition carries a key a tuple reference tells apart and an editable one, so the second is written here.
 */
const descriptionKey: Core.IdentityConstraint = {
	kind: 'unique',
	name: 'uniqueDescInSubNetwork',
	namespace: SCL_NAMESPACE,
	selector: [{ steps: [{ name: 'ConnectedAP', namespace: SCL_NAMESPACE }] }],
	fields: [[{ steps: [], attribute: { name: 'desc', namespace: '' } }]],
}

type TestCase = SclTest.BaseXmlTestCase & {
	/** The connection numbered, compared with the subnetwork's connections. */
	candidate: Record<string, string>
	expected: string
}

// The value a placement numbers: the first one free where the element sits, a sibling a tuple reference tells apart by
// uuid not compared.
describe('findUniqueValueInScope — the description a placed connection is numbered to', () => {
	const testCases: SclTest.TestCases<TestCase> = {
		"X's names naming Z's access point by uuid, Y's description -> the next description, X's connection told apart":
			{
				sourceXml: subnetworkXml,
				candidate: {
					iedName: 'X',
					apName: 'AP1',
					apUuid: 'e0000000-0000-4000-8000-000000000013',
					desc: 'Main',
				},
				expected: 'Main_1',
			},
	}

	async function act({ testCase, source }: SclTest.ActParams<TestCase>): Promise<void> {
		const parentRef = { tagName: 'SubNetwork', id: 'subnetwork' } as const
		const read = await readConstraintScope(source.query, { parentRef, childTag: 'ConnectedAP' })
		const scope = { ...read, constraints: [...read.constraints, descriptionKey] }
		expect(
			findUniqueValueInScope({
				scope,
				parentRef,
				childTag: 'ConnectedAP',
				candidate: testCase.candidate,
				attr: 'desc',
			}),
		).toBe(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})
