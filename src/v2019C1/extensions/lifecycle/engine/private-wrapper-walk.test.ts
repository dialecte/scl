import { opaqueWrappersOf, walkedChildrenOf } from './private-wrapper-walk'

import { describe, expect } from 'vitest'

import { ALL_XMLNS_NAMESPACES, CUSTOM_RECORD_ID_ATTRIBUTE, runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

const id = CUSTOM_RECORD_ID_ATTRIBUTE
const ns = ALL_XMLNS_NAMESPACES

type WalkCase = SclTest.BaseXmlTestCase & {
	/** The tags of the children the walk pairs, and the ids of the wrappers compared whole. */
	expected: { walked: string[]; opaque: string[] }
}

// A function holding an SCL Private: a vendor's XML, the extension's own elements, those two nested, a leaf.
describe('walkedChildrenOf - the children the walk pairs of an element holding SCL Privates', () => {
	const testCases: SclTest.TestCases<WalkCase> = {
		'a Private holding a vendor’s XML → its elements left to the whole comparison of the wrapper': {
			sourceXml: /* xml */ `
			<SCL ${ns} xmlns:acme="urn:acme:p1" ${id}="root">
				<Substation name="S1" ${id}="sub">
					<VoltageLevel name="V1" ${id}="vl">
						<Bay name="B1" ${id}="bay">
							<Function name="Prot" ${id}="function">
								<Private type="ACME-CONFIG" ${id}="vendor-wrapper"><acme:Config ${id}="config"><acme:Param name="t" ${id}="param"/></acme:Config></Private>
							</Function>
						</Bay>
					</VoltageLevel>
				</Substation>
			</SCL>
		`,
			expected: { walked: [], opaque: ['vendor-wrapper'] },
		},
		'a Private holding the extension’s elements → walked as ever': {
			sourceXml: /* xml */ `
			<SCL ${ns} xmlns:acme="urn:acme:p1" ${id}="root">
				<Substation name="S1" ${id}="sub">
					<VoltageLevel name="V1" ${id}="vl">
						<Bay name="B1" ${id}="bay">
							<Function name="Prot" ${id}="function">
								<Private type="eIEC61850-6-100" ${id}="own-wrapper"><eIEC61850-6-100:FunctionSclRef ${id}="own-ref"/></Private>
							</Function>
						</Bay>
					</VoltageLevel>
				</Substation>
			</SCL>
		`,
			expected: { walked: ['FunctionSclRef'], opaque: [] },
		},
		'a Private holding the extension’s elements through a vendor’s one → walked as ever': {
			sourceXml: /* xml */ `
			<SCL ${ns} xmlns:acme="urn:acme:p1" ${id}="root">
				<Substation name="S1" ${id}="sub">
					<VoltageLevel name="V1" ${id}="vl">
						<Bay name="B1" ${id}="bay">
							<Function name="Prot" ${id}="function">
								<Private type="eIEC61850-6-100" ${id}="own-wrapper"><acme:Private ${id}="inner" type="x"><eIEC61850-6-100:FunctionSclRef ${id}="own-ref"/></acme:Private></Private>
							</Function>
						</Bay>
					</VoltageLevel>
				</Substation>
			</SCL>
		`,
			expected: { walked: ['Private'], opaque: [] },
		},
		'a Private holding text → no element to pair, nothing opaque': {
			sourceXml: /* xml */ `
			<SCL ${ns} xmlns:acme="urn:acme:p1" ${id}="root">
				<Substation name="S1" ${id}="sub">
					<VoltageLevel name="V1" ${id}="vl">
						<Bay name="B1" ${id}="bay">
							<Function name="Prot" ${id}="function">
								<Private type="ACME-NOTE" ${id}="leaf">note</Private>
							</Function>
						</Bay>
					</VoltageLevel>
				</Substation>
			</SCL>
		`,
			expected: { walked: [], opaque: [] },
		},
	}

	async function act({ source, testCase }: SclTest.ActParams<WalkCase>): Promise<void> {
		const node = await source.query.any.getTree({
			tagName: 'Function',
			id: 'function',
		} as Scl.Ref<'Function'>)
		if (!node) throw new Error('tree required')
		expect({
			walked: walkedChildrenOf({ node }).map((child) => child.tagName),
			opaque: [...opaqueWrappersOf({ node }).keys()],
		}).toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})
