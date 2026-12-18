/// <reference types="vite/client" />
import { forkAct } from '../../integration/asd/fork-test-steps'
import { listGroups, reportAndApply } from '../../integration/integration-helpers'
import {
	gainTheLinkToCat,
	inSequence,
	linkTheProjectsOwnCategoryPx,
} from './__tests__/category-links-test-edits'
import { updateApplicationFromSameFile } from './__tests__/category-links-test-steps'

import { describe, expect, it } from 'vitest'

import { allGroups } from '@/v2019C1/extensions/lifecycle/engine/diff'
import {
	ALL_XMLNS_NAMESPACES,
	CUSTOM_RECORD_ID_ATTRIBUTE,
	openSclDocument,
	runSclTestCases,
} from '@/v2019C1/test'

import type { ForkTestCase } from '../../integration/asd/fork-test-steps.types'
import type { DocumentEdit } from './__tests__/category-links-test-steps.types'
import type { LifecycleTarget } from '@/v2019C1/extensions/lifecycle/contract.types'
import type { SclTest } from '@/v2019C1/test'

const id = CUSTOM_RECORD_ID_ATTRIBUTE
const ns = ALL_XMLNS_NAMESPACES

/** The fixtures of this file, whole documents read as they are. */
const FIXTURES: Readonly<Record<string, string>> = import.meta.glob<string>(
	'./fixtures/keeps-project-references/*.xml',
	{ query: '?raw', import: 'default', eager: true },
)

function fixtureOf(name: string): string {
	return FIXTURES[`./fixtures/keeps-project-references/${name}.xml`] ?? ''
}

const catTemplate = fixtureOf('a-template-application-linking-the-category-cat')
const catAndCat2Template = fixtureOf('a-template-application-linking-the-categories-cat-and-cat2')
const catAndCat2Project = fixtureOf(
	'a-project-holding-the-categories-cat-and-cat2-in-its-substation',
)
const catCat2AndPxProject = fixtureOf('a-project-holding-the-categories-cat-cat2-and-px')
const variantTemplate = fixtureOf(
	'a-template-application-of-the-functions-prot-and-ctl-with-a-variant-adding-ctl',
)

/** The newer template drops its link to CAT2, which still classifies a function of the application. */
async function dropTheLinkToCat2({ tx }: Parameters<DocumentEdit>[0]): Promise<void> {
	await tx.delete({ tagName: 'FunctionCategoryRef', id: 'link-2' })
}

/** The newer template drops the function Ctl, its reference and its classification. */
async function dropTheFunctionCtl({ tx }: Parameters<DocumentEdit>[0]): Promise<void> {
	await tx.delete({ tagName: 'FunctionRef', id: 'function-ref-ctl' })
	await tx.delete({ tagName: 'FunctionCatRef', id: 'classification-2' })
	await tx.delete({ tagName: 'Function', id: 'function-ctl' })
}

describe('an application updated from the template it was placed from - what the update removes today', () => {
	it("a link the project added to a category, the template's role also gaining a link of the same tag → the project's link is listed removed", async () => {
		const update = await updateApplicationFromSameFile({
			sourceXml: catTemplate,
			targetXml: catCat2AndPxProject,
			editProject: linkTheProjectsOwnCategoryPx,
			editTemplate: gainTheLinkToCat,
		})
		expect([...update.groups].sort()).toEqual([
			'added FunctionCategoryRef',
			'removed FunctionCategoryRef',
		])
		expect(update.links).not.toContain('PX')
	})

	it('a link the template dropped, accepted by the consumer → the link is removed', async () => {
		const update = await updateApplicationFromSameFile({
			sourceXml: catAndCat2Template,
			targetXml: catAndCat2Project,
			editTemplate: dropTheLinkToCat2,
			decide: function acceptEveryGroup(report) {
				return new Map(allGroups(report).map((group) => [group.id, 'accept']))
			},
		})
		expect(update.groups).toEqual(['target-only FunctionCategoryRef'])
		expect(update.links).toEqual(['CAT'])
	})

	it("a reference to an element a newer template removes, the element carrying the template's lineage → it is listed as removed with that element", async () => {
		const update = await updateApplicationFromSameFile({
			sourceXml: variantTemplate,
			targetXml: catAndCat2Project,
			editTemplate: inSequence(dropTheFunctionCtl),
		})
		expect(update.groups).toContain('removed FunctionRef')
		expect(update.groups).toContain('removed Function')
	})
})

type UpdateBayTestCase = SclTest.BaseXmlTestCase & {
	targetXml: string
	/** The next revision of the bay template. */
	nextXml: string
	/** The groups of the update's report, `<change> <tag>`, sorted. */
	expectedGroups: string[]
}

/** The bay template placed in, then updated in, the project's voltage level. */
function lifecycleOf(params: {
	query: SclTest.ActParams<UpdateBayTestCase>['source']['query']
	scenario: 'instantiate' | 'template'
}): LifecycleTarget {
	return {
		verb: 'ssd',
		sourceQuery: params.query,
		ref: { tagName: 'Bay', id: 'source-feeder' },
		anchor: { tagName: 'VoltageLevel', id: 'project-voltage-level' },
		scenario: params.scenario,
	}
}

/**
 * Places the bay template in the project, then updates the placement from the newer revision of the template, every
 * group at its suggested action: what the update listed is asserted, the document it leaves is the case's export.
 */
async function updateBayFromNextRevision({
	testCase,
	project,
	source,
	target,
}: SclTest.ActParams<UpdateBayTestCase>): Promise<SclTest.ActResult> {
	if (!target) throw new Error('target required')
	await reportAndApply({
		document: target,
		lifecycle: lifecycleOf({ query: source.query, scenario: 'instantiate' }),
	})
	const next = await openSclDocument({ project, xml: testCase.nextXml, label: 'revision 2' })
	const { report } = await reportAndApply({
		document: target,
		lifecycle: lifecycleOf({ query: next.query, scenario: 'template' }),
	})
	expect(listGroups(report)).toEqual(testCase.expectedGroups)
	return { assertOn: 'target' as const }
}

/** The bay template, revision 1: a breaker whose second terminal sits on CN2. */
const firstBreakerRevision = /* xml */ `
	<SCL ${ns} ${id}="source">
		<Header id="feeder" uuid="feeder-file-uuid" version="0" revision="2" ${id}="source-header"/>
		<Substation name="TEMPLATE" ${id}="source-substation">
			<VoltageLevel name="TEMPLATE" ${id}="source-voltage-level">
				<Bay name="Feeder" uuid="feeder-uuid" ${id}="source-feeder">
					<ConductingEquipment name="QA1" type="CBR" uuid="breaker-uuid" ${id}="source-breaker">
						<Terminal name="T1" connectivityNode="TEMPLATE/TEMPLATE/Feeder/CN1" substationName="TEMPLATE" voltageLevelName="TEMPLATE" bayName="Feeder" cNodeName="CN1" ${id}="source-terminal-1"/>
						<Terminal name="T2" connectivityNode="TEMPLATE/TEMPLATE/Feeder/CN2" substationName="TEMPLATE" voltageLevelName="TEMPLATE" bayName="Feeder" cNodeName="CN2" ${id}="source-terminal-2"/>
					</ConductingEquipment>
					<ConnectivityNode name="CN1" pathName="TEMPLATE/TEMPLATE/Feeder/CN1" uuid="cn1-uuid" ${id}="source-cn-1"/>
					<ConnectivityNode name="CN2" pathName="TEMPLATE/TEMPLATE/Feeder/CN2" uuid="cn2-uuid" ${id}="source-cn-2"/>
					<ConnectivityNode name="CN3" pathName="TEMPLATE/TEMPLATE/Feeder/CN3" uuid="cn3-uuid" ${id}="source-cn-3"/>
				</Bay>
			</VoltageLevel>
		</Substation>
	</SCL>
`

/** Revision 2: the second terminal moves to CN3. */
const nextBreakerRevision = /* xml */ `
	<SCL ${ns} ${id}="source">
		<Header id="feeder" uuid="feeder-file-uuid" version="0" revision="2" ${id}="source-header"/>
		<Substation name="TEMPLATE" ${id}="source-substation">
			<VoltageLevel name="TEMPLATE" ${id}="source-voltage-level">
				<Bay name="Feeder" uuid="feeder-uuid" ${id}="source-feeder">
					<ConductingEquipment name="QA1" type="CBR" uuid="breaker-uuid" ${id}="source-breaker">
						<Terminal name="T1" connectivityNode="TEMPLATE/TEMPLATE/Feeder/CN1" substationName="TEMPLATE" voltageLevelName="TEMPLATE" bayName="Feeder" cNodeName="CN1" ${id}="source-terminal-1"/>
						<Terminal name="T2" connectivityNode="TEMPLATE/TEMPLATE/Feeder/CN3" substationName="TEMPLATE" voltageLevelName="TEMPLATE" bayName="Feeder" cNodeName="CN3" ${id}="source-terminal-2"/>
					</ConductingEquipment>
					<ConnectivityNode name="CN1" pathName="TEMPLATE/TEMPLATE/Feeder/CN1" uuid="cn1-uuid" ${id}="source-cn-1"/>
					<ConnectivityNode name="CN2" pathName="TEMPLATE/TEMPLATE/Feeder/CN2" uuid="cn2-uuid" ${id}="source-cn-2"/>
					<ConnectivityNode name="CN3" pathName="TEMPLATE/TEMPLATE/Feeder/CN3" uuid="cn3-uuid" ${id}="source-cn-3"/>
				</Bay>
			</VoltageLevel>
		</Substation>
	</SCL>
`

/** The bay template, revision 1: a transformer whose winding has its neutral point on CN1. */
const firstTransformerRevision = /* xml */ `
	<SCL ${ns} ${id}="source">
		<Header id="feeder" uuid="feeder-file-uuid" version="0" revision="2" ${id}="source-header"/>
		<Substation name="TEMPLATE" ${id}="source-substation">
			<VoltageLevel name="TEMPLATE" ${id}="source-voltage-level">
				<Bay name="Feeder" uuid="feeder-uuid" ${id}="source-feeder">
					<PowerTransformer name="TR1" type="PTR" uuid="transformer-uuid" ${id}="source-transformer">
						<TransformerWinding name="W1" type="PTW" uuid="winding-uuid" ${id}="source-winding">
							<NeutralPoint connectivityNode="TEMPLATE/TEMPLATE/Feeder/CN1" substationName="TEMPLATE" voltageLevelName="TEMPLATE" bayName="Feeder" cNodeName="CN1" ${id}="source-neutral"/>
						</TransformerWinding>
					</PowerTransformer>
					<ConnectivityNode name="CN1" pathName="TEMPLATE/TEMPLATE/Feeder/CN1" uuid="cn1-uuid" ${id}="source-cn-1"/>
					<ConnectivityNode name="CN2" pathName="TEMPLATE/TEMPLATE/Feeder/CN2" uuid="cn2-uuid" ${id}="source-cn-2"/>
				</Bay>
			</VoltageLevel>
		</Substation>
	</SCL>
`

/** Revision 2: the neutral point moves to CN2. */
const nextTransformerRevision = /* xml */ `
	<SCL ${ns} ${id}="source">
		<Header id="feeder" uuid="feeder-file-uuid" version="0" revision="2" ${id}="source-header"/>
		<Substation name="TEMPLATE" ${id}="source-substation">
			<VoltageLevel name="TEMPLATE" ${id}="source-voltage-level">
				<Bay name="Feeder" uuid="feeder-uuid" ${id}="source-feeder">
					<PowerTransformer name="TR1" type="PTR" uuid="transformer-uuid" ${id}="source-transformer">
						<TransformerWinding name="W1" type="PTW" uuid="winding-uuid" ${id}="source-winding">
							<NeutralPoint connectivityNode="TEMPLATE/TEMPLATE/Feeder/CN2" substationName="TEMPLATE" voltageLevelName="TEMPLATE" bayName="Feeder" cNodeName="CN2" ${id}="source-neutral"/>
						</TransformerWinding>
					</PowerTransformer>
					<ConnectivityNode name="CN1" pathName="TEMPLATE/TEMPLATE/Feeder/CN1" uuid="cn1-uuid" ${id}="source-cn-1"/>
					<ConnectivityNode name="CN2" pathName="TEMPLATE/TEMPLATE/Feeder/CN2" uuid="cn2-uuid" ${id}="source-cn-2"/>
				</Bay>
			</VoltageLevel>
		</Substation>
	</SCL>
`

const projectXml = /* xml */ `
	<SCL ${ns} ${id}="project">
		<Header id="project" uuid="project-file-uuid" ${id}="project-header"/>
		<Substation name="S1" ${id}="project-substation">
			<VoltageLevel name="V1" ${id}="project-voltage-level"/>
		</Substation>
	</SCL>
`

describe('ssd update: a connection point the newer template moves to another connectivity node', () => {
	const testCases: SclTest.TestCases<UpdateBayTestCase> = {
		'an equipment whose Terminal a newer template moves to another connectivity node → one Terminal per connectivity node and no third Terminal':
			{
				sourceXml: firstBreakerRevision,
				targetXml: projectXml,
				nextXml: nextBreakerRevision,
				expectedGroups: ['added Terminal', 'removed Terminal'],
				expectedQueries: [
					'//default:ConductingEquipment[@name="QA1"]/default:Terminal[@cNodeName="CN1"]',
					'//default:ConductingEquipment[@name="QA1"]/default:Terminal[@cNodeName="CN3"]',
				],
				unexpectedQueries: [
					'//default:Terminal[@cNodeName="CN2"]',
					'(//default:ConductingEquipment[@name="QA1"]/default:Terminal)[3]',
				],
			},
		'an equipment whose NeutralPoint a newer template moves to another connectivity node → one NeutralPoint':
			{
				sourceXml: firstTransformerRevision,
				targetXml: projectXml,
				nextXml: nextTransformerRevision,
				expectedGroups: ['added NeutralPoint', 'removed NeutralPoint'],
				expectedQueries: ['//default:NeutralPoint[@cNodeName="CN2"]'],
				unexpectedQueries: [
					'//default:NeutralPoint[@cNodeName="CN1"]',
					'(//default:NeutralPoint)[2]',
				],
			},
	}

	runSclTestCases.withExport({ testCases, act: updateBayFromNextRevision })
})

describe('asd fork: a reference the previous revision never held', () => {
	const testCases: SclTest.TestCases<ForkTestCase> = {
		'a fork of the same file with a reference the previous revision never held → it is listed as removed':
			{
				sourceXml: fixtureOf('a-newer-revision-of-an-application-holding-no-allocation-role'),
				targetXml: fixtureOf('a-project-holding-the-allocation-role-bcu-for-its-application'),
				baseXml: fixtureOf('a-newer-revision-of-an-application-holding-no-allocation-role'),
				applicationUuid: 'application-uuid',
				anchor: { id: 'project-bay' },
				expectedInstances: ['application-uuid', 'function-uuid'],
				expectedGroups: ['removed AllocationRoleRef', 'target-only AllocationRole'],
				expectedQueries: ['//v2019C1:AllocationRole[@uuid="role-bcu-uuid"]'],
				unexpectedQueries: ['//v2019C1:AllocationRoleRef'],
			},
	}

	runSclTestCases.withExport({ testCases, act: forkAct })
})
