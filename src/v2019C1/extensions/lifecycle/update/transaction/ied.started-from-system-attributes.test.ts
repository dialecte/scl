import icdVersion2 from './fixtures/icd-p1-version-2-gaining-ptoc-ggio-and-lgos-2-dropping-ptrc.xml?raw'
import icdVersion2OfferingConfLdName from './fixtures/icd-p1-version-2-offering-conf-ld-name.xml?raw'
import icdVersion2StatingItsOriginalEdition from './fixtures/icd-p1-version-2-stating-its-original-edition-2007-a-1.xml?raw'
import projectWestNamingItsLogicalDevice from './fixtures/project-west-with-bay1-p1-naming-its-logical-device.xml?raw'
import projectWest from './fixtures/project-west-with-p1-placed-as-bay1-p1-and-bay2-p1-an-s-ied-and-a-copy.xml?raw'

import { describe, expect } from 'vitest'

import {
	importSource,
	onlyIed,
	projectRoot,
} from '@/v2019C1/extensions/lifecycle/apply/ied-placement-test-steps'
import { runSclTestCases } from '@/v2019C1/test'

import type { SclTest } from '@/v2019C1/test'

// What the system tool gives an IED is the project's: the name of a logical device, when the device lets the system tool
// name them. The edition of the device file the IED came from follows the newer file, read from it when it states none.
describe('tx.lifecycle.update.ied - what the system tool gives an IED updated from a new version of its ICD', () => {
	const testCases: SclTest.TestCases = {
		'version 2 offering ConfLdName, BAY1_P1 naming LD0 WestBay1Prot → the name kept, BAY1_P1 updated':
			{
				// version 2's LD0 carries no ldName; its IED lets the system tool name logical devices
				sourceXml: icdVersion2OfferingConfLdName,
				targetXml: projectWestNamingItsLogicalDevice,
				expectedQueries: [
					'/default:SCL/default:IED[@name="BAY1_P1"][@configVersion="2"]//default:LDevice[@inst="LD0"][@ldName="WestBay1Prot"]',
				],
			},
		'version 2 without ConfLdName, BAY1_P1 naming LD0 WestBay1Prot → the name follows version 2, none':
			{
				// version 2's LD0 carries no ldName; the device names its logical devices itself
				sourceXml: icdVersion2,
				targetXml: projectWestNamingItsLogicalDevice,
				expectedQueries: [
					'/default:SCL/default:IED[@name="BAY1_P1"][@configVersion="2"]//default:LDevice[@inst="LD0"]',
				],
				unexpectedQueries: ['//default:IED[@name="BAY1_P1"]//default:LDevice[@ldName]'],
			},
		'version 2 stating no original edition, a 2007 B 4 file, BAY1_P1 of 2007 B 4 → still 2007 B 4':
			{
				// version 2's IED carries no originalScl*; its SCL root is 2007 B 4
				sourceXml: icdVersion2,
				targetXml: projectWest,
				expectedQueries: [
					'/default:SCL/default:IED[@name="BAY1_P1"][@configVersion="2"][@originalSclVersion="2007"][@originalSclRevision="B"][@originalSclRelease="4"]',
				],
			},
		'version 2 stating its original edition 2007 A 1, BAY1_P1 of 2007 B 4 → 2007 A 1, the file followed':
			{
				// version 2's IED states the edition of the device's first file
				sourceXml: icdVersion2StatingItsOriginalEdition,
				targetXml: projectWest,
				expectedQueries: [
					'/default:SCL/default:IED[@name="BAY1_P1"][@configVersion="2"][@originalSclVersion="2007"][@originalSclRevision="A"][@originalSclRelease="1"]',
				],
			},
	}

	async function act(
		params: SclTest.ActParams<SclTest.BaseXmlTestCase>,
	): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const sourceQuery = await importSource({ project, xml: testCase.sourceXml, fileName: 'P1.icd' })
		const iedRef = await onlyIed({ sourceQuery })
		const anchor = await projectRoot(target.query)
		await target
			.transaction(async function updateTheIed(tx) {
				await tx.lifecycle.update.ied({
					sourceQuery,
					iedRef,
					anchor,
					fileType: 'ICD',
					targetInstance: { tagName: 'IED', id: 'bay1-p1' },
				})
			})
			.catch(function refused(error: unknown): never {
				return expect.fail(`the update was refused: ${String(error)}`)
			})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})
