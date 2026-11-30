import isdTemplateRevisedGainingAp2 from '../integration/ied/fixtures/isd-template-of-a-bay-controller-revised-gaining-access-point-ap2.xml?raw'
import projectNorthWithAnotherSpecification from './fixtures/project-north-with-bcu1-and-another-ied-named-specification.xml?raw'
import { projectRoot } from './ied-placement-test-steps'

import { describe } from 'vitest'

import { readAttribute } from '@/v2019C1/helpers'
import { runSclTestCases } from '@/v2019C1/test'

import type { Config, Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'
import type * as Core from '@dialecte/core'

/** The IED of a document named `name`. */
async function iedNamed(params: {
	query: Core.Query<Config>
	name: string
}): Promise<Scl.Ref<'IED'>> {
	const ieds = await params.query.getRecordsByTagName('IED')
	const ied = ieds.find((record) => readAttribute({ record, name: 'name' }) === params.name)
	if (!ied) throw new Error(`no IED named ${params.name}`)
	return { tagName: 'IED', id: ied.id }
}

// An update adding a connection writes it naming the IED as the project names it from the start: a connection the
// source names by names only (written so through the API, the import gives it the uuid) never names, even for a moment, another IED of the project holding the source's name, which
// so records no file of the project.
describe('tx.lifecycle.apply - an IED update adding a connection named by names only', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		// the revision gains AP2 and its connection on the station bus (that one stripped of its uuid); the project holds BCU1 and an
		// IED of the template's name, SPECIFICATION
		'BCU1 gaining AP2 beside a project IED named SPECIFICATION → the connection names BCU1, SPECIFICATION records no file':
			{
				sourceXml: isdTemplateRevisedGainingAp2,
				targetXml: projectNorthWithAnotherSpecification,
				expectedQueries: [
					'/default:SCL/default:Communication/default:SubNetwork[@name="StationBus"]/default:ConnectedAP[@iedName="BCU1"][@apName="AP2"][@apUuid=//default:IED[@name="BCU1"]/default:AccessPoint[@name="AP2"]/@uuid]',
					'/default:SCL/default:IED[@name="SPECIFICATION"][@uuid="c0000000-0000-4000-8000-000000000030"][not(default:MinRequestedSCDFiles)]',
					'/default:SCL/default:IED[@name="BCU1"]/default:MinRequestedSCDFiles/default:MinRequestedSCDFile[@fileUuid="f0000000-0000-4000-8000-000000000020"]',
				],
				unexpectedQueries: ['//default:ConnectedAP[@iedName="SPECIFICATION"]'],
			},
	}

	async function act({
		project,
		target,
		testCase,
	}: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		const imported = await project.importFile(
			new File([testCase.sourceXml], 'BCU_Template.isd', { type: 'text/xml' }),
		)
		const source = project.openDocument(imported.documentId)
		await source.transaction(async function nameByNamesOnly(tx) {
			// only the connection the revision gains: AP1's stays paired with the project's by its uuid
			const gained = await tx.findByAttributes({
				tagName: 'ConnectedAP',
				attributes: { apName: 'AP2' },
			})
			for (const connection of gained) {
				await tx.update(
					{ tagName: 'ConnectedAP', id: connection.id },
					{ attributes: { apUuid: undefined } },
				)
			}
		})
		const lifecycle = {
			verb: 'ied',
			sourceQuery: source.query,
			ref: await iedNamed({ query: source.query, name: 'SPECIFICATION' }),
			anchor: await projectRoot(target.query),
			scenario: 'template',
			targetInstance: await iedNamed({ query: target.query, name: 'BCU1' }),
		} as const
		const report = await target.query.lifecycle.report(lifecycle)
		await target.transaction(async function applyUpdate(tx) {
			await tx.lifecycle.apply({ ...lifecycle, report, resolution: { decisions: new Map() } })
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})
