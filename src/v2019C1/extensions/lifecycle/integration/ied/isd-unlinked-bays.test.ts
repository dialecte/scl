/// <reference types="vite/client" />

import unlinkedBaysIsdXml from './fixtures/isd-unlinked-bays.xml?raw'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import { ALL_XMLNS_NAMESPACES, runSclTestCases } from '@/v2019C1/test'

import type { SclTest } from '@/v2019C1/test'

const ns = ALL_XMLNS_NAMESPACES

/** A project of one substation and one voltage level, no bay, no IED. */
const projectXml = /* xml */ `
	<SCL ${ns}>
		<Header id="project" fileType="SSD" uuid="f0000000-0000-4000-8000-000000000020" version="1" revision="A"/>
		<Substation name="S1" uuid="b0000000-0000-4000-8000-000000000001">
			<VoltageLevel name="V1" uuid="b0000000-0000-4000-8000-000000000002"/>
		</Substation>
	</SCL>
`

/**
 * An ISD whose specification is spread over two bays of its scaffolding, with nothing between the bays: the
 * specification is placed whole from the root of the project, both bays together under one voltage level of it.
 */
describe('instantiate.ied of an ISD carrying one IED per bay of an unlinked template', () => {
	const testCases: SclTest.TestCases = {
		'the specification placed from the root of the project: the IED, and both bays under one voltage level of the substation':
			{
				sourceXml: unlinkedBaysIsdXml,
				targetXml: projectXml,
				expectedQueries: [
					'/default:SCL/default:IED[@name="BCU_1"]',
					'/default:SCL/default:Substation[@name="S1"]/default:VoltageLevel[default:Bay[@name="Q01"]][default:Bay[@name="Q02"]]',
					'//default:Bay[@name="Q01"]/default:Function[@name="BayControl"]/default:LNode[@iedName="BCU_1"]',
					'//default:Bay[@name="Q02"]/default:Function[@name="FeederProtection"]/default:LNode[@iedName="BCU_1"]',
				],
				unexpectedQueries: [
					'//default:IED[@name="SPECIFICATION"]',
					'//default:Substation[@name="TEMPLATE"]',
					'//*[@iedName="SPECIFICATION"]',
				],
			},
	}

	async function act({
		source,
		target,
	}: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		const [ied] = await source.query.getRecordsByTagName('IED')
		if (!ied) throw new Error('the template holds no IED')
		const root = await target.query.getRoot()
		const refusal = await target
			.transaction(async function placeSpecification(tx) {
				await tx.lifecycle.instantiate.ied({
					sourceQuery: source.query,
					iedRef: { tagName: 'IED', id: ied.id },
					anchor: { tagName: 'SCL', id: root.id },
					fileType: 'ISD',
					overrides: new Map([[ied.id, { name: 'BCU_1' }]]),
				})
			})
			.then(
				() => undefined,
				(error: unknown) => toDialecteError(error)?.key,
			)
		expect(refusal).toBeUndefined()
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})
