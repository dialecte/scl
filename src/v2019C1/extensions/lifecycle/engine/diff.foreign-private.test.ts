import { diff } from './diff'

import { describe, expect, it } from 'vitest'

import {
	ALL_XMLNS_NAMESPACES,
	CUSTOM_RECORD_ID_ATTRIBUTE,
	createSclTestProject,
} from '@/v2019C1/test'

import type { DiffNode } from './diff.types'
import type { Scl } from '@/v2019C1/config'

const id = CUSTOM_RECORD_ID_ATTRIBUTE
const ns = ALL_XMLNS_NAMESPACES

const functionRef = { tagName: 'Function', id: 'fn-1' } as Scl.Ref<'Function'>

/** A template function with one logical node and its types. */
const sourceXml = /* xml */ `
	<SCL ${ns} ${id}="fsd">
		<Substation name="TEMPLATE" ${id}="sub-s">
			<VoltageLevel name="TEMPLATE" ${id}="vl-s">
				<Bay name="TEMPLATE" ${id}="bay-s">
					<Function name="Prot" ${id}="fn-1" uuid="fn-src-uuid">
						<LNode iedName="None" lnClass="CSWI" lnInst="1" lnType="CSWI_Type" ${id}="lnode-1" uuid="lnode-src-uuid"/>
					</Function>
				</Bay>
			</VoltageLevel>
		</Substation>
		<DataTypeTemplates ${id}="dtt-s">
			<LNodeType id="CSWI_Type" lnClass="CSWI" ${id}="lnt-s">
				<DO name="Pos" type="DPC_Type" ${id}="do-s"/>
			</LNodeType>
			<DOType id="DPC_Type" cdc="DPC" ${id}="dot-s">
				<DA name="stVal" bType="BOOLEAN" fc="ST" ${id}="da-s"/>
			</DOType>
		</DataTypeTemplates>
	</SCL>
`

/** The project's instance of the template function holding a vendor Private in an SCL Private of the vendor's prefix. */
const instanceWithVendorPrivateXml = /* xml */ `
	<SCL ${ns} ${id}="scd">
		<Substation name="S1" ${id}="sub-t">
			<VoltageLevel name="V1" ${id}="vl-t">
				<Bay name="B1" ${id}="bay-t1">
					<Function name="Prot" uuid="fn-ins-uuid" templateUuid="fn-src-uuid" ${id}="fn-ins">
						<LNode iedName="None" lnClass="CSWI" lnInst="1" lnType="CSWI_Type" uuid="lnode-ins-uuid" templateUuid="lnode-src-uuid" ${id}="lnode-ins"/>
						<Private ${id}="wrapper" type="v"><v:Private xmlns:v="urn:vendor" ${id}="vendor-private" type="ACME"><v:Setting ${id}="vendor-setting"/></v:Private></Private>
					</Function>
				</Bay>
			</VoltageLevel>
		</Substation>
		<DataTypeTemplates ${id}="dtt-t">
			<LNodeType id="CSWI_Type" lnClass="CSWI" ${id}="lnt-t">
				<DO name="Pos" type="DPC_Type" ${id}="do-t"/>
			</LNodeType>
			<DOType id="DPC_Type" cdc="DPC" ${id}="dot-t">
				<DA name="stVal" bType="BOOLEAN" fc="ST" ${id}="da-t"/>
			</DOType>
		</DataTypeTemplates>
	</SCL>
`

/** The same instance holding a native logical node the template never wrote. */
const instanceWithOwnLNodeXml = /* xml */ `
	<SCL ${ns} ${id}="scd">
		<Substation name="S1" ${id}="sub-t">
			<VoltageLevel name="V1" ${id}="vl-t">
				<Bay name="B1" ${id}="bay-t1">
					<Function name="Prot" uuid="fn-ins-uuid" templateUuid="fn-src-uuid" ${id}="fn-ins">
						<LNode iedName="None" lnClass="CSWI" lnInst="1" lnType="CSWI_Type" uuid="lnode-ins-uuid" templateUuid="lnode-src-uuid" ${id}="lnode-ins"/>
						<LNode iedName="None" lnClass="CSWI" lnInst="2" lnType="CSWI_Type" uuid="lnode-own-uuid" ${id}="lnode-own"/>
					</Function>
				</Bay>
			</VoltageLevel>
		</Substation>
		<DataTypeTemplates ${id}="dtt-t">
			<LNodeType id="CSWI_Type" lnClass="CSWI" ${id}="lnt-t">
				<DO name="Pos" type="DPC_Type" ${id}="do-t"/>
			</LNodeType>
			<DOType id="DPC_Type" cdc="DPC" ${id}="dot-t">
				<DA name="stVal" bType="BOOLEAN" fc="ST" ${id}="da-t"/>
			</DOType>
		</DataTypeTemplates>
	</SCL>
`

/** The nodes of a diff tree the project holds and the template does not, each the root of what it holds. */
function targetOnly(node: DiffNode): string[] {
	if (node.change === 'target-only') return [`${node.tagName}:${node.instanceRef?.id}`]
	return node.children.flatMap(targetOnly)
}

const instanceRef = { tagName: 'Function', id: 'fn-ins' } as Scl.Ref<'Function'>

describe('diff - what the project added to an instance, a vendor Private read as core reads it', () => {
	const cases = {
		'the instance holds a vendor Private (another namespace) with a setting, of a type the template never writes → nothing listed, the project’s data kept':
			{
				instanceXml: instanceWithVendorPrivateXml,
				expectedTargetOnly: [] as string[],
			},
		'the instance holds a native logical node the template never wrote → it is listed, so an empty list above is the vendor Private left alone':
			{
				instanceXml: instanceWithOwnLNodeXml,
				expectedTargetOnly: ['LNode:lnode-own'],
			},
	}

	it.each(Object.entries(cases))('%s', async (_, { instanceXml, expectedTargetOnly }) => {
		const { source, target } = await createSclTestProject({
			sourceXml,
			targetXml: instanceXml,
		})
		if (!target) throw new Error('target required')

		const report = await diff({
			sourceQuery: source.document.query,
			targetQuery: target.document.query,
			sourceRootRef: functionRef,
			instanceRootRef: instanceRef,
		})

		expect(report.root.tagName).toBe('Function')
		expect(report.root.change).not.toBe('target-only')
		expect(report.root.change).not.toBe('source-only')
		expect(targetOnly(report.root)).toEqual(expectedTargetOnly)
	})
})
