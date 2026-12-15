import aBayTemplateWhoseS1GainsPdis1Xml from '../../report/query/fixtures/a-bay-template-whose-s1-gains-pdis-1.xml?raw'
import aBayTemplateWhoseConnectionGainsAnAddress from './fixtures/a-bay-template-whose-s1-connection-gains-an-address.xml?raw'
import projectConnectedNowhere from './fixtures/a-project-holding-the-bay-template-placed-twice-connected-nowhere.xml?raw'
import projectConnectedUnderDefaultSubnet from './fixtures/a-project-holding-the-bay-template-placed-twice-connected-under-default-subnet.xml?raw'

import { describe } from 'vitest'

import { allGroups } from '@/v2019C1/extensions/lifecycle/engine/diff'
import { runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

const scopeRef = { tagName: 'Bay', id: 'source-bay' } as const satisfies Scl.Ref<'Bay'>
const anchor = {
	tagName: 'VoltageLevel',
	id: 'project-voltage-level',
} as const satisfies Scl.Ref<Scl.ElementsOf>

// The IED copies of a bay template placed twice are connected where the project connects them: updating the template
// connects nothing again, and adds no subnetwork for a connection that is there.
describe('tx.lifecycle.update.ssd - the connections of the IED copies of a bay placed twice', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		// the project's two copies S1 and S1_1 are connected under Default_Subnet; the template's S1 is on W01
		'both copies connected under Default_Subnet, the template S1 on W01 → no W01 added, two connections in all':
			{
				sourceXml: aBayTemplateWhoseS1GainsPdis1Xml,
				targetXml: projectConnectedUnderDefaultSubnet,
				expectedQueries: [
					'/default:SCL/default:Communication[count(default:SubNetwork)=1][count(default:SubNetwork/default:ConnectedAP)=2]/default:SubNetwork[@name="Default_Subnet"][default:ConnectedAP[@iedName="S1"]][default:ConnectedAP[@iedName="S1_1"]]',
				],
				unexpectedQueries: ['//default:SubNetwork[@name="W01"]'],
			},
		// the template changes nothing but a connection of S1 the copies lack: the copies are not reported unchanged
		'both copies connected nowhere, the template S1 on W01 with an address → the connection group of each copy accepted, W01 added once holding both connections':
			{
				sourceXml: aBayTemplateWhoseConnectionGainsAnAddress,
				targetXml: projectConnectedNowhere,
				expectedQueries: [
					'/default:SCL/default:Communication[count(default:SubNetwork)=1]/default:SubNetwork[@name="W01"][count(default:ConnectedAP)=2][default:ConnectedAP[@iedName="S1"][default:Address/default:P[@type="IP"][.="10.0.0.9"]]][default:ConnectedAP[@iedName="S1_1"][default:Address/default:P[@type="IP"][.="10.0.0.9"]]]',
					'/default:SCL[count(//default:IED[@name="S1" or @name="S1_1"]/default:IEDSourceFiles/default:SclFileReference[@fileUuid="40000000-0000-4000-8000-000000000030"])=2]',
					'//default:IED[@name="S1"]/default:IEDSourceFiles/default:SclFileReference[@fileUuid="40000000-0000-4000-8000-000000000030"]',
					'//default:IED[@name="S1_1"]/default:IEDSourceFiles/default:SclFileReference[@fileUuid="40000000-0000-4000-8000-000000000030"]',
				],
			},
	}

	async function act({
		source,
		target,
	}: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		const lifecycle = {
			verb: 'ssd',
			sourceQuery: source.query,
			ref: scopeRef,
			anchor,
			scenario: 'template',
		} as const
		const report = await target.query.lifecycle.report(lifecycle)
		// an update waits for the consumer's decisions: every group is accepted
		const decisions = new Map(allGroups(report).map((group) => [group.id, 'accept' as const]))
		await target.transaction(async function applySsd(tx) {
			return tx.lifecycle.apply({ ...lifecycle, report, resolution: { decisions } })
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})
