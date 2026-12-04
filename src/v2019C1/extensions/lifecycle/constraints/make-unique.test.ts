import { makeUnique } from './make-unique'

import { describe, expect } from 'vitest'

import { ALL_XMLNS_NAMESPACES, CUSTOM_RECORD_ID_ATTRIBUTE, runSclTestCases } from '@/v2019C1/test'

import type { PlacementResolution } from './resolve-placement-collision.types'
import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

const id = CUSTOM_RECORD_ID_ATTRIBUTE
const ns = ALL_XMLNS_NAMESPACES

/** A bay holding `names` as functions; the last one is the element made unique. */
function bayWith(names: string[]): string {
	const functions = names
		.map(
			(name, index) =>
				`<Function name="${name}" uuid="function-${index}" ${id}="function-${index}"/>`,
		)
		.join('\n')
	return /* xml */ `
		<SCL ${ns} ${id}="root">
			<Substation name="S1" ${id}="substation">
				<VoltageLevel name="V1" ${id}="voltage-level">
					<Bay name="B1" ${id}="bay">
						${functions}
					</Bay>
				</VoltageLevel>
			</Substation>
		</SCL>
	`
}

/** A substation holding `names` as applications, in its Private; the last one is made unique. */
function substationWith(names: string[]): string {
	const applications = names
		.map(
			(name, index) =>
				`<eIEC61850-6-100:Application name="${name}" uuid="application-${index}" ${id}="application-${index}"/>`,
		)
		.join('\n')
	return /* xml */ `
		<SCL ${ns} ${id}="root">
			<Substation name="S1" ${id}="substation">
				<Private type="eIEC61850-6-100" ${id}="private">
					${applications}
				</Private>
			</Substation>
		</SCL>
	`
}

type TestCase = SclTest.BaseXmlTestCase & {
	/** The element made unique. */
	ref?: Scl.Ref<Scl.ElementsOf>
	/** The record id of the function made unique (when no `ref`). */
	functionId?: string
	expected: PlacementResolution
}

describe("makeUnique — an element gets a value free where it sits, in the engine's one numbering", () => {
	const testCases: SclTest.TestCases<TestCase> = {
		'a function named like another of its bay -> numbered _1': {
			allowInvalidFixture: {
				reason: 'two functions of one bay share a name: the number the second gets',
				violations: [{ check: 'uniqueness', code: 'uniqueChildNameInBay' }],
			},
			sourceXml: bayWith(['HMI_Fn', 'HMI_Fn']),
			functionId: 'function-1',
			expected: { status: 'resolved', attr: 'name', from: 'HMI_Fn', to: 'HMI_Fn_1' },
			expectedQueries: [
				'//default:Bay/default:Function[@name="HMI_Fn"]',
				'//default:Bay/default:Function[@name="HMI_Fn_1"]',
			],
		},
		'a numbered name taken -> the next number, never a second one': {
			allowInvalidFixture: {
				reason: 'two functions of one bay share a numbered name: the number the second gets',
				violations: [{ check: 'uniqueness', code: 'uniqueChildNameInBay' }],
			},
			sourceXml: bayWith(['HMI_Fn_1', 'HMI_Fn_1']),
			functionId: 'function-1',
			expected: { status: 'resolved', attr: 'name', from: 'HMI_Fn_1', to: 'HMI_Fn_2' },
			expectedQueries: ['//default:Bay/default:Function[@name="HMI_Fn_2"]'],
			unexpectedQueries: ['//default:Bay/default:Function[@name="HMI_Fn_1_1"]'],
		},
		'an application named like another of its substation, both in its Private (a wrapper the uniqueness rule looks through) -> numbered _1':
			{
				allowInvalidFixture: {
					reason: 'two applications of one substation share a name: the number the second gets',
					violations: [{ check: 'uniqueness', code: 'uniqueChildNameInSubstation' }],
				},
				sourceXml: substationWith(['HMI_App', 'HMI_App']),
				ref: { tagName: 'Application', id: 'application-1' } as Scl.Ref<Scl.ElementsOf>,
				expected: { status: 'resolved', attr: 'name', from: 'HMI_App', to: 'HMI_App_1' },
				expectedQueries: ['//v2019C1:Application[@name="HMI_App_1"]'],
			},
		'a name free in its bay -> left as it is': {
			sourceXml: bayWith(['Prot', 'HMI_Fn']),
			functionId: 'function-1',
			expected: { status: 'ok' },
			expectedQueries: ['//default:Bay/default:Function[@name="HMI_Fn"]'],
			unexpectedQueries: ['//default:Bay/default:Function[@name="HMI_Fn_1"]'],
		},
	}

	async function act({
		testCase,
		source,
	}: SclTest.ActParams<TestCase>): Promise<SclTest.ActResult> {
		const ref =
			testCase.ref ?? ({ tagName: 'Function', id: testCase.functionId } as Scl.Ref<Scl.ElementsOf>)
		await source.transaction(async (tx) => {
			const resolution = await makeUnique(tx, { ref })
			expect(resolution).toEqual(testCase.expected)
		})
		return { assertOn: 'source' }
	}

	runSclTestCases.withExport({ testCases, act })
})

/** A subnetwork with the connections of X's access point and of X_1's, a copy of X, each named by uuid. */
const subnetworkXml = /* xml */ `
	<SCL ${ns} ${id}="root">
		<Communication ${id}="communication">
			<SubNetwork name="StationBus" ${id}="subnetwork">
				<ConnectedAP iedName="X" apName="AP1" apUuid="e0000000-0000-4000-8000-000000000011" ${id}="connection-x"/>
				<ConnectedAP iedName="X_1" apName="AP1" apUuid="e0000000-0000-4000-8000-000000000012" ${id}="connection-copy"/>
			</SubNetwork>
		</Communication>
		<IED name="X" uuid="e0000000-0000-4000-8000-000000000001" ${id}="ied-x">
			<AccessPoint name="AP1" uuid="e0000000-0000-4000-8000-000000000011" ${id}="access-point-x"/>
		</IED>
		<IED name="X_1" uuid="e0000000-0000-4000-8000-000000000002" ${id}="ied-copy">
			<AccessPoint name="AP1" uuid="e0000000-0000-4000-8000-000000000012" ${id}="access-point-copy"/>
		</IED>
	</SCL>
`

type StaleNamesTestCase = SclTest.BaseXmlTestCase & {
	/** The connection made unique. */
	ref: Scl.Ref<Scl.ElementsOf>
	/** The names written on it before, not the ones its access point gives. */
	staleNames: { iedName: string }
	/** The names its access point gives, written back before the commit. */
	names: { iedName: string }
	expected: PlacementResolution
}

// A connection with another's names while it names another access point by uuid: its names follow the access point it
// names, so nothing collides, as the report and the commit read it.
describe('makeUnique — a connection naming another access point by uuid than the one its names give', () => {
	const testCases: SclTest.TestCases<StaleNamesTestCase> = {
		"the copy's connection with X's names, the copy's access point by uuid -> already unique": {
			sourceXml: subnetworkXml,
			ref: { tagName: 'ConnectedAP', id: 'connection-copy' } as Scl.Ref<Scl.ElementsOf>,
			staleNames: { iedName: 'X' },
			names: { iedName: 'X_1' },
			expected: { status: 'ok' },
			expectedQueries: [
				'//default:SubNetwork/default:ConnectedAP[@iedName="X"][@apUuid="e0000000-0000-4000-8000-000000000011"]',
				'//default:SubNetwork/default:ConnectedAP[@iedName="X_1"][@apUuid="e0000000-0000-4000-8000-000000000012"]',
			],
		},
	}

	async function act({
		testCase,
		source,
	}: SclTest.ActParams<StaleNamesTestCase>): Promise<SclTest.ActResult> {
		const resolution = await source.transaction(async function makeStaleConnectionUnique(tx) {
			// written on the connection itself: an added connection takes its names from its access point, so a referrer
			// edited directly is the only way its names differ from the ones its uuid gives
			await tx.update(testCase.ref, { attributes: testCase.staleNames })
			const resolved = await makeUnique(tx, { ref: testCase.ref })
			await tx.update(testCase.ref, { attributes: testCase.names })
			return resolved
		})
		expect(resolution).toEqual(testCase.expected)
		return { assertOn: 'source' }
	}

	runSclTestCases.withExport({ testCases, act })
})
