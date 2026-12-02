import icdVersion2 from '../../update/transaction/fixtures/icd-p1-version-2-gaining-ptoc-ggio-and-lgos-2-dropping-ptrc.xml?raw'
import icdOfAnotherManufacturer from '../../update/transaction/fixtures/icd-p1-version-2-of-another-manufacturer.xml?raw'
import icdVersion2OfferingConfLdName from '../../update/transaction/fixtures/icd-p1-version-2-offering-conf-ld-name.xml?raw'
import icdOfAnotherProductTypeCarryingTheUuid from '../../update/transaction/fixtures/icd-p1x-version-2-its-ied-carrying-the-uuid-bay1-p1-names.xml?raw'
import icdOfAnotherProductType from '../../update/transaction/fixtures/icd-p1x-version-2-of-another-product-type.xml?raw'
import projectWestNamingItsLogicalDevice from '../../update/transaction/fixtures/project-west-with-bay1-p1-naming-its-logical-device.xml?raw'
import projectWest from '../../update/transaction/fixtures/project-west-with-p1-placed-as-bay1-p1-and-bay2-p1-an-s-ied-and-a-copy.xml?raw'

import { describe, expect } from 'vitest'

import {
	importSource,
	onlyIed,
	projectRoot,
} from '@/v2019C1/extensions/lifecycle/apply/ied-placement-test-steps'
import { runSclTestCases } from '@/v2019C1/test'

import type { DiffNode, DiffReport } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'

type ReportCase = SclTest.BaseXmlTestCase & { expected: unknown }

// What the system tool gave the IED is not the device file's to change: the report lists no difference of it.
describe('query.lifecycle.report - what the system tool gave an IED updated from a new version of its ICD', () => {
	const testCases: SclTest.TestCases<ReportCase> = {
		'version 2 offering ConfLdName, BAY1_P1 naming LD0 WestBay1Prot → no ldName difference listed':
			{
				// version 2's LD0 carries no ldName; its IED lets the system tool name logical devices
				sourceXml: icdVersion2OfferingConfLdName,
				targetXml: projectWestNamingItsLogicalDevice,
				expected: [],
			},
		'version 2 stating no original edition, a 2007 B 4 file, BAY1_P1 of 2007 B 4 → no original edition difference listed':
			{
				// version 2's IED carries no originalScl*; its SCL root is 2007 B 4
				sourceXml: icdVersion2,
				targetXml: projectWest,
				expected: [],
			},
	}

	async function act({ project, target, testCase }: SclTest.ActParams<ReportCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const report = await reportOfBay1({ project, target, sourceXml: testCase.sourceXml })
		const listed = report.instances
			.flatMap((instance) => listedNodes(instance.tree))
			.flatMap((node) => [...(node.attributeChanges ?? []), ...(node.keptAttributeChanges ?? [])])
			.map(({ name }) => name)
			.filter((name) => name === 'ldName' || name.startsWith('originalScl'))
		expect(listed).toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// An update started from the IED the consumer names is not proven a version of its device: a file of another
// manufacturer or product type is told.
describe('query.lifecycle.report - the device of an IED updated from an ICD with no uuids', () => {
	const testCases: SclTest.TestCases<ReportCase> = {
		'version 2 of product type P1X, from BAY1_P1 of type P1 → warning device-identity-differs naming the type':
			{
				// the file's IED is ACME P1X; BAY1_P1 is ACME P1
				sourceXml: icdOfAnotherProductType,
				targetXml: projectWest,
				expected: [
					{
						code: 'device-identity-differs',
						instance: expect.objectContaining({ id: 'bay1-p1' }),
						type: { before: 'P1', after: 'P1X' },
					},
				],
			},
		'version 2 of manufacturer OTHER, from BAY1_P1 of ACME → warning device-identity-differs naming the manufacturer':
			{
				// the file's IED is OTHER P1; BAY1_P1 is ACME P1
				sourceXml: icdOfAnotherManufacturer,
				targetXml: projectWest,
				expected: [
					{
						code: 'device-identity-differs',
						instance: expect.objectContaining({ id: 'bay1-p1' }),
						manufacturer: { before: 'ACME', after: 'OTHER' },
					},
				],
			},
		'version 2 of product type P1X whose IED carries the uuid BAY1_P1 names → no device-identity-differs, found by lineage':
			{
				// the file's IED carries BAY1_P1's templateUuid: the lineage proves the device
				sourceXml: icdOfAnotherProductTypeCarryingTheUuid,
				targetXml: projectWest,
				expected: [],
			},
	}

	async function act({ project, target, testCase }: SclTest.ActParams<ReportCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const report = await reportOfBay1({ project, target, sourceXml: testCase.sourceXml })
		const identity = (report.warnings ?? []).filter(
			(warning) => warning.code === 'device-identity-differs',
		)
		expect(identity).toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

async function reportOfBay1(params: {
	project: SclTest.ActParams<ReportCase>['project']
	target: NonNullable<SclTest.ActParams<ReportCase>['target']>
	sourceXml: string
}): Promise<DiffReport> {
	const { project, target, sourceXml } = params
	const sourceQuery = await importSource({ project, xml: sourceXml, fileName: 'P1.icd' })
	const ref = await onlyIed({ sourceQuery })
	const anchor = await projectRoot(target.query)
	return target.query.lifecycle
		.report({
			verb: 'ied',
			sourceQuery,
			ref,
			anchor,
			targetInstance: { tagName: 'IED', id: 'bay1-p1' },
		})
		.catch(function refused(error: unknown): never {
			return expect.fail(`the report was refused: ${String(error)}`)
		})
}

/** A node and every node below it. */
function listedNodes(node: DiffNode): DiffNode[] {
	return [node, ...node.children.flatMap(listedNodes)]
}
