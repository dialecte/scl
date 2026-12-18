import { findByName, reportAndApply } from '../integration-helpers'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import { ssd as updateSsd } from '@/v2019C1/extensions/lifecycle/update/transaction'
import { ALL_XMLNS_NAMESPACES, CUSTOM_RECORD_ID_ATTRIBUTE, runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { TopologyStructuralTag } from '@/v2019C1/constants'
import type { LifecycleScenario } from '@/v2019C1/extensions/lifecycle/contract.types'
import type { SclTest } from '@/v2019C1/test'

const id = CUSTOM_RECORD_ID_ATTRIBUTE
const ns = ALL_XMLNS_NAMESPACES

type TestCase = SclTest.BaseXmlTestCase & {
	targetXml: string
	/** The element of the template the consumer names, by its tag and its name. */
	scope: { tagName: TopologyStructuralTag; name: string }
	scenario: LifecycleScenario
}

const projectVoltageLevel = {
	tagName: 'VoltageLevel',
	id: 'project-voltage-level',
} as Scl.Ref<'VoltageLevel'>

const projectXml = /* xml */ `
	<SCL ${ns} ${id}="project">
		<Header id="project" uuid="project-file-uuid" ${id}="project-header"/>
		<Substation name="S1" ${id}="project-substation">
			<VoltageLevel name="V1" ${id}="project-voltage-level"/>
		</Substation>
	</SCL>
`

/** Two bays with nothing between them: each breaker sits on the node of its own bay. */
const unlinkedBaysXml = /* xml */ `
	<SCL ${ns} ${id}="source">
		<Header id="bays" uuid="bays-file-uuid" version="0" revision="1" ${id}="source-header"/>
		<Substation name="TEMPLATE" ${id}="source-substation">
			<VoltageLevel name="TEMPLATE" ${id}="source-voltage-level">
				<Bay name="B1" uuid="b1-uuid" ${id}="bay-1">
					<ConnectivityNode name="L1" pathName="TEMPLATE/TEMPLATE/B1/L1" uuid="node-1-uuid" ${id}="node-1"/>
					<ConductingEquipment name="QA1" type="CBR" uuid="qa1-uuid" ${id}="equipment-1">
						<Terminal name="T1" connectivityNode="TEMPLATE/TEMPLATE/B1/L1" substationName="TEMPLATE" voltageLevelName="TEMPLATE" bayName="B1" cNodeName="L1" cNodeUuid="node-1-uuid" ${id}="terminal-1"/>
					</ConductingEquipment>
				</Bay>
				<Bay name="B2" uuid="b2-uuid" ${id}="bay-2">
					<ConnectivityNode name="L1" pathName="TEMPLATE/TEMPLATE/B2/L1" uuid="node-2-uuid" ${id}="node-2"/>
					<ConductingEquipment name="QA1" type="CBR" uuid="qa2-uuid" ${id}="equipment-2">
						<Terminal name="T1" connectivityNode="TEMPLATE/TEMPLATE/B2/L1" substationName="TEMPLATE" voltageLevelName="TEMPLATE" bayName="B2" cNodeName="L1" cNodeUuid="node-2-uuid" ${id}="terminal-2"/>
					</ConductingEquipment>
				</Bay>
			</VoltageLevel>
		</Substation>
	</SCL>
`

/** Two bays, the breaker of the second on a node of the first. */
const linkedBaysXml = /* xml */ `
	<SCL ${ns} ${id}="source">
		<Header id="bays" uuid="bays-file-uuid" version="0" revision="1" ${id}="source-header"/>
		<Substation name="TEMPLATE" ${id}="source-substation">
			<VoltageLevel name="TEMPLATE" ${id}="source-voltage-level">
				<Bay name="B1" uuid="b1-uuid" ${id}="bay-1">
					<ConnectivityNode name="L1" pathName="TEMPLATE/TEMPLATE/B1/L1" uuid="node-1-uuid" ${id}="node-1"/>
				</Bay>
				<Bay name="B2" uuid="b2-uuid" ${id}="bay-2">
					<ConductingEquipment name="QA1" type="CBR" uuid="qa2-uuid" ${id}="equipment-2">
						<Terminal name="T1" connectivityNode="TEMPLATE/TEMPLATE/B1/L1" substationName="TEMPLATE" voltageLevelName="TEMPLATE" bayName="B1" cNodeName="L1" cNodeUuid="node-1-uuid" ${id}="terminal-2"/>
					</ConductingEquipment>
				</Bay>
			</VoltageLevel>
		</Substation>
	</SCL>
`

// A template is placed whole: the bays a scaffolding holds go together, linked by a reference or not, each terminal
// on the node of its own bay; an update that places a template for the first time places it the same way.
describe('ssd: a template placed whole', () => {
	const testCases: SclTest.TestCases<TestCase> = {
		'two bays with no reference between them, instantiated by their scaffolding: both placed, each terminal on its own node':
			{
				sourceXml: unlinkedBaysXml,
				targetXml: projectXml,
				scope: { tagName: 'VoltageLevel', name: 'TEMPLATE' },
				scenario: 'instantiate',
				expectedQueries: [
					'//default:VoltageLevel[@name="V1"]/default:Bay[@name="B1"]//default:Terminal[@cNodeUuid = //default:ConnectivityNode[@templateUuid="node-1-uuid"]/@uuid][@bayName="B1"]',
					'//default:VoltageLevel[@name="V1"]/default:Bay[@name="B2"]//default:Terminal[@cNodeUuid = //default:ConnectivityNode[@templateUuid="node-2-uuid"]/@uuid][@bayName="B2"]',
				],
				unexpectedQueries: [
					'//default:VoltageLevel[@name="TEMPLATE"]',
					'//default:Terminal[@cNodeUuid="node-1-uuid"]',
					'//default:Terminal[@cNodeUuid="node-2-uuid"]',
				],
			},
		'two linked bays, an update that places them for the first time: the same placement as an instantiate':
			{
				sourceXml: linkedBaysXml,
				targetXml: projectXml,
				scope: { tagName: 'Bay', name: 'B1' },
				scenario: 'template',
				expectedQueries: [
					'//default:VoltageLevel[@name="V1"]/default:Bay[@name="B1"]',
					'//default:Bay[@name="B2"]//default:Terminal[@cNodeUuid = //default:ConnectivityNode[@templateUuid="node-1-uuid"]/@uuid][@bayName="B1"]',
				],
				unexpectedQueries: [
					'//default:VoltageLevel[2]',
					'//default:VoltageLevel[@name="TEMPLATE"]',
				],
			},
	}

	async function act({
		testCase,
		source,
		target,
	}: SclTest.ActParams<TestCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		const ref = await findByName(source.query, testCase.scope)
		const refusal = await reportAndApply({
			document: target,
			lifecycle: {
				verb: 'ssd',
				sourceQuery: source.query,
				ref,
				anchor: projectVoltageLevel,
				scenario: testCase.scenario,
			},
		}).then(
			() => undefined,
			(error: unknown) => toDialecteError(error)?.key,
		)
		expect(refusal).toBeUndefined()
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// The update verb run on its own, naming no element of the template: the scope is the whole template, the first
// placement places every unit of it, not the first one alone.
describe('update.ssd: a template placed for the first time, no element of it named', () => {
	type FirstPlacementCase = SclTest.BaseXmlTestCase & { targetXml: string }

	const testCases: SclTest.TestCases<FirstPlacementCase> = {
		'two bays with no reference between them: both placed, each terminal on its own node': {
			sourceXml: unlinkedBaysXml,
			targetXml: projectXml,
			expectedQueries: [
				'//default:VoltageLevel[@name="V1"]/default:Bay[@name="B1"][@templateUuid="b1-uuid"]',
				'//default:VoltageLevel[@name="V1"]/default:Bay[@name="B2"][@templateUuid="b2-uuid"]',
			],
			unexpectedQueries: ['//default:VoltageLevel[@name="TEMPLATE"]'],
		},
		'two linked bays: both placed, the terminal on the node of the other': {
			sourceXml: linkedBaysXml,
			targetXml: projectXml,
			expectedQueries: [
				'//default:VoltageLevel[@name="V1"]/default:Bay[@name="B1"][@templateUuid="b1-uuid"]',
				'//default:VoltageLevel[@name="V1"]/default:Bay[@name="B2"][@templateUuid="b2-uuid"]',
			],
			unexpectedQueries: ['//default:VoltageLevel[@name="TEMPLATE"]'],
		},
	}

	async function act({
		source,
		target,
	}: SclTest.ActParams<FirstPlacementCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		await target.transaction(async function placeFirstTime(tx) {
			await updateSsd(tx, {
				sourceQuery: source.query,
				targetParent: projectVoltageLevel,
				scenario: 'template',
			})
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})
