import { describe, expect } from 'vitest'

import { ALL_XMLNS_NAMESPACES, CUSTOM_RECORD_ID_ATTRIBUTE, runSclTestCases } from '@/v2019C1/test'
import { storedAmong } from '@/v2019C1/test/stored-among'

import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test/hydrated-test.types'

const id = CUSTOM_RECORD_ID_ATTRIBUTE
const ns = ALL_XMLNS_NAMESPACES

type TestCase = SclTest.BaseXmlTestCase & {
	/** The elements deleted, in one transaction. */
	deleted: Scl.Ref<Scl.ElementsOf>[]
}

/** A function whose wrapper holds `content`, a breaker, and an application referring to the first relation. */
function relationsXml(content: string, params: { relationReference?: boolean } = {}): string {
	const { relationReference = true } = params
	const reference = relationReference
		? `<eIEC61850-6-100:PowerSystemRelationRef ${id}="relation-ref" powerSystemRelation="S1/F1/PSR1" powerSystemRelationUuid="uuid-psr1" />`
		: ''
	return /* xml */ `
		<SCL ${ns} ${id}="root">
			<Substation ${id}="substation" name="S1">
				<Private ${id}="substation-private" type="eIEC61850-6-100">
					<eIEC61850-6-100:Application ${id}="application" name="A1" uuid="uuid-application">
						<eIEC61850-6-100:FunctionRole ${id}="role" name="R1">
							<eIEC61850-6-100:FunctionRoleContent ${id}="content">
								<eIEC61850-6-100:FunctionRef function="S1/F2" functionUuid="uuid-f2" />
								${reference}
							</eIEC61850-6-100:FunctionRoleContent>
						</eIEC61850-6-100:FunctionRole>
					</eIEC61850-6-100:Application>
				</Private>
				<VoltageLevel ${id}="voltage-level" name="V1">
					<Bay ${id}="bay" name="B1">
						<ConductingEquipment ${id}="equipment" name="CB1" type="CBR" uuid="uuid-equipment" />
					</Bay>
				</VoltageLevel>
				<Function ${id}="function" name="F1" uuid="uuid-f1">
					<Private ${id}="private" type="eIEC61850-6-100">
						${content}
					</Private>
				</Function>
				<Function ${id}="other-function" name="F2" uuid="uuid-f2">
					<Private ${id}="other-private" type="eIEC61850-6-100"/>
				</Function>
			</Substation>
		</SCL>
	`
}

const oneRelation = /* xml */ `
	<eIEC61850-6-100:PowerSystemRelations ${id}="relations">
		<eIEC61850-6-100:PowerSystemRelation ${id}="psr1" name="PSR1" uuid="uuid-psr1" relation="S1/V1/B1/CB1" relationUuid="uuid-equipment" />
	</eIEC61850-6-100:PowerSystemRelations>
`

const twoRelations = /* xml */ `
	<eIEC61850-6-100:PowerSystemRelations ${id}="relations">
		<eIEC61850-6-100:PowerSystemRelation ${id}="psr1" name="PSR1" uuid="uuid-psr1" relation="S1/V1/B1/CB1" relationUuid="uuid-equipment" />
		<eIEC61850-6-100:PowerSystemRelation ${id}="psr2" name="PSR2" uuid="uuid-psr2" relation="S1/V1/B1/CB1" relationUuid="uuid-equipment" />
	</eIEC61850-6-100:PowerSystemRelations>
`

const RELATION_1 = { tagName: 'PowerSystemRelation', id: 'psr1' } as const
const RELATION_2 = { tagName: 'PowerSystemRelation', id: 'psr2' } as const

// What a transaction leaves holding nothing goes at its commit when it has no reason to stay: a wrapper with no
// child and no text, an element whose definition needs a child it no longer holds — whoever wrote.
describe('the commit removes the containers a transaction left holding nothing', () => {
	const testCases: SclTest.TestCases<TestCase> = {
		'the only relation deleted → its list and the wrapper go, the reference to it too': {
			sourceXml: relationsXml(oneRelation),
			deleted: [RELATION_1],
			expectedQueries: ['//default:Function[@name="F1"]'],
			unexpectedQueries: [
				'//v2019C1:PowerSystemRelations',
				'//default:Function[@name="F1"]/default:Private',
				'//v2019C1:PowerSystemRelationRef',
			],
		},
		'one of two relations deleted → the list and the other stay': {
			sourceXml: relationsXml(twoRelations),
			deleted: [RELATION_2],
			expectedQueries: ['//v2019C1:PowerSystemRelations/v2019C1:PowerSystemRelation[@name="PSR1"]'],
			unexpectedQueries: ['//v2019C1:PowerSystemRelation[@name="PSR2"]'],
		},
		'both relations deleted in one transaction → the list and the wrapper go': {
			sourceXml: relationsXml(twoRelations),
			deleted: [RELATION_1, RELATION_2],
			expectedQueries: ['//default:Function[@name="F1"]'],
			unexpectedQueries: [
				'//v2019C1:PowerSystemRelations',
				'//default:Function[@name="F1"]/default:Private',
			],
		},
		'the wrapper holds something else → the list goes, the wrapper stays': {
			sourceXml: relationsXml(`
				${oneRelation}
				<eIEC61850-6-100:ProcessResources ${id}="resources">
					<eIEC61850-6-100:ProcessResource ${id}="resource" name="R1" />
				</eIEC61850-6-100:ProcessResources>
			`),
			deleted: [RELATION_1],
			expectedQueries: ['//default:Function[@name="F1"]/default:Private/v2019C1:ProcessResources'],
			unexpectedQueries: ['//v2019C1:PowerSystemRelations'],
		},
		'the equipment a relation names deleted → the relation, its list and the wrapper go': {
			sourceXml: relationsXml(oneRelation),
			deleted: [{ tagName: 'ConductingEquipment', id: 'equipment' }],
			expectedQueries: ['//default:Function[@name="F1"]'],
			unexpectedQueries: [
				'//v2019C1:PowerSystemRelations',
				'//default:Function[@name="F1"]/default:Private',
			],
		},
		'the function holding them deleted → everything below goes, without error': {
			sourceXml: relationsXml(oneRelation),
			deleted: [{ tagName: 'Function', id: 'function' }],
			unexpectedQueries: ['//v2019C1:PowerSystemRelations', '//default:Function[@name="F1"]'],
		},
		'the wrapper deleted → without error': {
			sourceXml: relationsXml(oneRelation),
			deleted: [{ tagName: 'Private', id: 'private' }],
			expectedQueries: ['//default:Function[@name="F1"]'],
			unexpectedQueries: ['//v2019C1:PowerSystemRelations'],
		},
		'an empty wrapper the transaction did not touch stays': {
			sourceXml: relationsXml(oneRelation),
			deleted: [RELATION_1],
			expectedQueries: ['//default:Function[@name="F2"]/default:Private'],
			unexpectedQueries: ['//default:Function[@name="F1"]/default:Private'],
		},
		'the last reference of a category deleted → the category and its wrapper go, and the reference to the category':
			{
				sourceXml: relationsXml(
					`<eIEC61850-6-100:FunctionCategory ${id}="category" name="C1" uuid="uuid-category">
						<eIEC61850-6-100:FunctionCatRef ${id}="category-ref" function="S1/F2" functionUuid="uuid-f2" />
					</eIEC61850-6-100:FunctionCategory>`,
					{ relationReference: false },
				).replace(
					'<eIEC61850-6-100:FunctionRef function="S1/F2" functionUuid="uuid-f2" />',
					'<eIEC61850-6-100:FunctionRef function="S1/F2" functionUuid="uuid-f2" /><eIEC61850-6-100:FunctionCategoryRef functionCategory="S1/F1/C1" functionCategoryUuid="uuid-category" />',
				),
				deleted: [{ tagName: 'FunctionCatRef', id: 'category-ref' }],
				expectedQueries: ['//v2019C1:FunctionRef[@functionUuid="uuid-f2"]'],
				unexpectedQueries: [
					'//v2019C1:FunctionCategory',
					'//v2019C1:FunctionCategoryRef',
					'//default:Function[@name="F1"]/default:Private',
				],
			},
		'the last process resource deleted → the list and the wrapper go': {
			sourceXml: relationsXml(
				`
				<eIEC61850-6-100:ProcessResources ${id}="resources">
					<eIEC61850-6-100:ProcessResource ${id}="resource" name="R1" />
				</eIEC61850-6-100:ProcessResources>
				`,
				{ relationReference: false },
			),
			deleted: [{ tagName: 'ProcessResource', id: 'resource' }],
			expectedQueries: ['//default:Function[@name="F1"]'],
			unexpectedQueries: [
				'//v2019C1:ProcessResources',
				'//default:Function[@name="F1"]/default:Private',
			],
		},
	}

	runSclTestCases.withExport({ testCases, act: deleteInOneTransaction })
})

async function deleteInOneTransaction({
	testCase,
	source,
}: SclTest.ActParams<TestCase>): Promise<SclTest.ActResult> {
	await source.transaction(async function deleteEach(tx) {
		for (const ref of testCase.deleted) await tx.delete(ref)
	})
	return { assertOn: 'source' }
}

/** A function whose 6-100 wrapper holds a relation list, and whose tool's wrapper holds one setting of the tool. */
const functionXml = /* xml */ `
	<SCL ${ns} xmlns:acme="http://example.com/acme" ${id}="root">
		<Substation ${id}="substation" name="S1">
			<Function ${id}="function" name="F1" uuid="uuid-f1">
				<Private ${id}="private" type="eIEC61850-6-100">
					<eIEC61850-6-100:PowerSystemRelations ${id}="relations">
						<eIEC61850-6-100:PowerSystemRelation ${id}="psr1" name="PSR1" uuid="uuid-psr1" />
					</eIEC61850-6-100:PowerSystemRelations>
				</Private>
				<Private ${id}="tool-private" type="ACME">
					<acme:Setting ${id}="tool-setting" name="mode" />
				</Private>
			</Function>
		</Substation>
	</SCL>
`

type WriteCase = SclTest.BaseXmlTestCase & {
	/** What the transaction writes. */
	write: (tx: Scl.Transaction) => Promise<void>
}

const FUNCTION = { tagName: 'Function', id: 'function' } as const

// What the transaction fills again, or what a tool holds, is not removed at the commit.
describe('the commit leaves what is filled again, or a tool holds', () => {
	const testCases: SclTest.TestCases<WriteCase> = {
		"a tool's wrapper the transaction empties stays": {
			sourceXml: functionXml,
			write: deleteTheToolSetting,
			expectedQueries: ['//default:Function/default:Private[@type="ACME"][not(*)]'],
		},
		'a wrapper of the dialecte created and left empty goes': {
			sourceXml: functionXml,
			write: addAnEmptyWrapper,
			unexpectedQueries: ['//default:Function/default:Private[@type="eIEC61850-6-100"][not(*)]'],
		},
		'a logical node created, its inputs emptied: the inputs go, its wrapper keeps the naming the commit writes':
			{
				sourceXml: functionXml,
				write: addALogicalNodeWithoutInput,
				expectedQueries: [
					'//default:LNode[@lnClass="PTRC"]/default:Private[@type="eIEC61850-6-100"]/v2019C1:LNodeSpecNaming',
				],
				unexpectedQueries: ['//v2019C1:LNodeInputs'],
			},
		'a logical node created, its inputs deleted: its wrapper keeps the naming the commit writes': {
			sourceXml: functionXml,
			write: addALogicalNodeAndDeleteItsInputs,
			expectedQueries: [
				'//default:LNode[@lnClass="PTRC"]/default:Private[@type="eIEC61850-6-100"]/v2019C1:LNodeSpecNaming',
			],
			unexpectedQueries: ['//v2019C1:LNodeInputs'],
		},
	}

	runSclTestCases.withExport({ testCases, act: writeInOneTransaction })
})

async function writeInOneTransaction({
	testCase,
	source,
}: SclTest.ActParams<WriteCase>): Promise<SclTest.ActResult> {
	await source.transaction(testCase.write)
	return { assertOn: 'source' }
}

async function deleteTheToolSetting(tx: Scl.Transaction): Promise<void> {
	await tx.any.delete({ tagName: 'Setting', id: 'tool-setting' })
}

async function addAnEmptyWrapper(tx: Scl.Transaction): Promise<void> {
	await tx.addChild(FUNCTION, { tagName: 'Private', attributes: { type: 'eIEC61850-6-100' } })
}

async function addALogicalNodeWithoutInput(tx: Scl.Transaction): Promise<void> {
	const lnode = await tx.addChild(FUNCTION, {
		tagName: 'LNode',
		attributes: { iedName: 'None', lnClass: 'PTRC', lnInst: '1' },
	})
	const inputs = await tx.addChild(lnode, { tagName: 'LNodeInputs' })
	const input = await tx.addChild(inputs, { tagName: 'SourceRef', attributes: { input: 'Trip' } })
	await tx.delete(input)
}

async function addALogicalNodeAndDeleteItsInputs(tx: Scl.Transaction): Promise<void> {
	const lnode = await tx.addChild(FUNCTION, {
		tagName: 'LNode',
		attributes: { iedName: 'None', lnClass: 'PTRC', lnInst: '1' },
	})
	const inputs = await tx.addChild(lnode, { tagName: 'LNodeInputs' })
	await tx.addChild(inputs, { tagName: 'SourceRef', attributes: { input: 'Trip' } })
	await tx.delete(inputs)
}

/**
 * A category classifying F1 through one reference, and an application whose role content holds a reference to the
 * category with a variant reference in it.
 */
const categoryReferenceXml = /* xml */ `
	<SCL ${ns} ${id}="root">
		<Substation ${id}="substation" name="S1">
			<Private ${id}="substation-private" type="eIEC61850-6-100">
				<eIEC61850-6-100:FunctionCategory ${id}="category" name="C1" uuid="uuid-category">
					<eIEC61850-6-100:FunctionCatRef ${id}="category-ref" function="S1/F1" functionUuid="uuid-f1" />
				</eIEC61850-6-100:FunctionCategory>
				<eIEC61850-6-100:Application ${id}="application" name="A1" uuid="uuid-application">
					<eIEC61850-6-100:FunctionalVariantGroup ${id}="variant-group" name="G1">
						<eIEC61850-6-100:FunctionalVariant ${id}="variant" name="FV1" uuid="uuid-variant" />
					</eIEC61850-6-100:FunctionalVariantGroup>
					<eIEC61850-6-100:FunctionRole ${id}="role" name="R1">
						<eIEC61850-6-100:FunctionRoleContent ${id}="content">
							<eIEC61850-6-100:FunctionCategoryRef ${id}="category-reference" functionCategory="S1/C1" functionCategoryUuid="uuid-category">
								<eIEC61850-6-100:FunctionalVariantRef ${id}="variant-reference" functionalVariant="FV1" functionalVariantUuid="uuid-variant" />
							</eIEC61850-6-100:FunctionCategoryRef>
						</eIEC61850-6-100:FunctionRoleContent>
					</eIEC61850-6-100:FunctionRole>
				</eIEC61850-6-100:Application>
			</Private>
			<Function ${id}="function" name="F1" uuid="uuid-f1"/>
		</Substation>
	</SCL>
`

// A reference the commit's own cascade deletes (the reference to a category it prunes) takes what it holds with it.
describe('the commit deletes what a reference it removes held', () => {
	type CascadeCase = SclTest.BaseXmlTestCase & {
		/** The elements deleted, in one transaction. */
		deleted: Scl.Ref<Scl.ElementsOf>[]
		/** The records that must be out of the store, not only out of the exported tree. */
		removed: Scl.Ref<Scl.ElementsOf>[]
	}

	const testCases: SclTest.TestCases<CascadeCase> = {
		'the last reference of a category deleted → the category pruned, the reference to it and the variant reference in it leave the store':
			{
				sourceXml: categoryReferenceXml,
				deleted: [{ tagName: 'FunctionCatRef', id: 'category-ref' }],
				removed: [
					{ tagName: 'FunctionCategory', id: 'category' },
					{ tagName: 'FunctionCategoryRef', id: 'category-reference' },
					{ tagName: 'FunctionalVariantRef', id: 'variant-reference' },
				],
				expectedQueries: [
					'//v2019C1:Application[@name="A1"]//v2019C1:FunctionalVariant[@name="FV1"]',
				],
				unexpectedQueries: [
					'//v2019C1:FunctionCategory',
					'//v2019C1:FunctionCategoryRef',
					'//v2019C1:FunctionalVariantRef',
				],
			},
	}

	runSclTestCases.withExport({
		testCases,
		act: async function deleteThenReadTheStore({ testCase, source }) {
			await source.transaction(async function deleteEach(tx) {
				for (const ref of testCase.deleted) await tx.delete(ref)
			})
			const stored = await storedAmong({ document: source, refs: testCase.removed })
			expect(stored).toEqual([])
			return { assertOn: 'source' }
		},
	})
})
