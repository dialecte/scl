import { describe, expect, it } from 'vitest'

import { SCL_NAMESPACES } from '@/v2019C1/config'
import {
	ALL_XMLNS_NAMESPACES,
	CUSTOM_RECORD_ID_ATTRIBUTE,
	createSclTestProject,
} from '@/v2019C1/test'

import type { Config, Scl } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'

const id = CUSTOM_RECORD_ID_ATTRIBUTE

/** A bay holding a vendor Private (another namespace) whose type is the 6-100 prefix, and no SCL Private. */
const sourceXml = /* xml */ `
	<SCL ${ALL_XMLNS_NAMESPACES} ${id}="root">
		<Substation ${id}="sub" name="S1">
			<VoltageLevel ${id}="vl" name="V1">
				<Bay ${id}="bay" name="B1">
					<v:Private xmlns:v="urn:vendor" ${id}="vendor-private" type="eIEC61850-6-100"/>
				</Bay>
			</VoltageLevel>
		</Substation>
	</SCL>
`

/** A bay whose SCL Private of type ACME holds a vendor Private (another namespace), the vendor's payload. */
const vendorPayloadXml = /* xml */ `
	<SCL ${ALL_XMLNS_NAMESPACES} ${id}="root">
		<Substation ${id}="sub" name="S1">
			<VoltageLevel ${id}="vl" name="V1">
				<Bay ${id}="bay" name="B1">
					<Private ${id}="private" type="ACME">
						<v:Private xmlns:v="urn:vendor" ${id}="vendor-payload"/>
					</Private>
				</Bay>
			</VoltageLevel>
		</Substation>
	</SCL>
`

/** A bay holding an empty SCL Private of the 6-100 type. */
const sixHundredPrivateXml = /* xml */ `
	<SCL ${ALL_XMLNS_NAMESPACES} ${id}="root">
		<Substation ${id}="sub" name="S1">
			<VoltageLevel ${id}="vl" name="V1">
				<Bay ${id}="bay" name="B1">
					<Private ${id}="scl-private" type="eIEC61850-6-100"/>
				</Bay>
			</VoltageLevel>
		</Substation>
	</SCL>
`

/** A bay holding an empty SCL Private of another type. */
const otherPrivateXml = /* xml */ `
	<SCL ${ALL_XMLNS_NAMESPACES} ${id}="root">
		<Substation ${id}="sub" name="S1">
			<VoltageLevel ${id}="vl" name="V1">
				<Bay ${id}="bay" name="B1">
					<Private ${id}="scl-private" type="ACME"/>
				</Bay>
			</VoltageLevel>
		</Substation>
	</SCL>
`

/** A 6-100 variable, as every row adds it. */
const variableToAdd = {
	tagName: 'Variable',
	namespace: SCL_NAMESPACES.v2019C1,
	attributes: { name: 'VX', value: '1' },
} as never

/** The 6-100 element a variable needs below it to be a valid document. */
const variableApplyToToAdd = {
	tagName: 'VariableApplyTo',
	namespace: SCL_NAMESPACES.v2019C1,
	attributes: {},
} as never

/** The namespace of each level above a record, nearest first, every stored level kept. */
async function storedChain(params: {
	query: Core.Query<Config>
	record: Scl.Ref<Scl.ElementsOf>
}): Promise<string[]> {
	const ancestors = await params.query.findAncestors(params.record, { unwrap: [] })
	return ancestors.map(function levelOf(ancestor) {
		return `${ancestor.tagName}@${ancestor.namespace.uri}`
	})
}

describe('the Private wrapper hook - a 6-100 element goes into an SCL Private, never a vendor one', () => {
	it('a variable added to a bay holding a vendor Private of the 6-100 type → wrapped in a new SCL Private, the vendor one left empty', async () => {
		const { source } = await createSclTestProject({ sourceXml })
		await source.document.transaction(async function addVariable(tx) {
			const variable = await tx.addChild(
				{ tagName: 'Bay', id: 'bay' } as Scl.Ref<'Bay'>,
				{
					tagName: 'Variable',
					namespace: SCL_NAMESPACES.v2019C1,
					attributes: { name: 'VX', value: '1' },
				} as never,
			)
			await tx.addChild(variable, {
				tagName: 'VariableApplyTo',
				namespace: SCL_NAMESPACES.v2019C1,
				attributes: {},
			} as never)
		})
		const query = source.document.query as Core.Query<Config>
		const [variable] = await query.getRecordsByTagName('Variable')
		const vendorPrivate = await query.getRecord({ tagName: 'Private', id: 'vendor-private' })
		const chain = await storedChain({ query, record: variable as Scl.Ref<Scl.ElementsOf> })

		expect(chain.slice(0, 2)).toEqual([
			`Private@${SCL_NAMESPACES.default.uri}`,
			`Bay@${SCL_NAMESPACES.default.uri}`,
		])
		expect(vendorPrivate?.children).toEqual([])
	})

	const refusals = {
		'a variable added inside a vendor Private (another namespace) held by an SCL Private of another type → refused, nothing written':
			{ sourceXml: vendorPayloadXml, parentId: 'vendor-payload' },
		'a variable added to an SCL Private of another type → refused, nothing written': {
			sourceXml: otherPrivateXml,
			parentId: 'scl-private',
		},
	}

	it.each(Object.entries(refusals))('%s', async (_, { sourceXml, parentId }) => {
		const { source } = await createSclTestProject({ sourceXml })
		await expect(
			source.document.transaction(async function addVariable(tx) {
				await tx.addChild({ tagName: 'Private', id: parentId } as Scl.Ref<'Private'>, variableToAdd)
			}),
		).rejects.toMatchObject({ cause: { key: 'INVALID_PARENT_CHILD' } })
		const query = source.document.query as Core.Query<Config>
		const variables = await query.getRecordsByTagName('Variable')
		const parent = await query.getRecord({ tagName: 'Private', id: parentId })

		expect(variables).toEqual([])
		expect(parent?.children).toEqual([])
	})

	it('a variable added to a 6-100 SCL Private → added there', async () => {
		const { source } = await createSclTestProject({ sourceXml: sixHundredPrivateXml })
		await source.document.transaction(async function addVariable(tx) {
			const variable = await tx.addChild(
				{ tagName: 'Private', id: 'scl-private' } as Scl.Ref<'Private'>,
				variableToAdd,
			)
			await tx.addChild(variable, variableApplyToToAdd)
		})
		const query = source.document.query as Core.Query<Config>
		const [variable] = await query.getRecordsByTagName('Variable')

		expect(variable?.parent?.id).toBe('scl-private')
	})
})
