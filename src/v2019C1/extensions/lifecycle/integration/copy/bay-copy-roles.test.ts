import { B1, B1_IN_VL1 } from './bay-copy-helpers.constants'
import { copyTarget, keyOf, ref, reportCopy } from './copy-helpers'
import roleXml from './fixtures/a-bay-holding-an-application-with-a-role.xml?raw'
import applicationsXml from './fixtures/a-bay-holding-applications.xml?raw'
import sharedXml from './fixtures/a-bay-holding-shared-elements.xml?raw'
import holdingNothingXml from './fixtures/another-ssd-with-a-header-holding-nothing.xml?raw'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { SsdCopyCase } from './copy-helpers.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { ApplyResult } from '@/v2019C1/extensions/lifecycle/apply/apply.types'
import type { Resolution } from '@/v2019C1/extensions/lifecycle/contract.types'
import type { DiffReport } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'
import type * as Core from '@dialecte/core'

// a-bay-holding-an-application-with-a-role.xml: VL1 holds the role R; B1 holds A1 (composing F1, naming R) and F1.
// a-bay-holding-shared-elements.xml: VL1 holds the role RV allocating F1 of B1; VL2 holds nothing.
// a-bay-holding-applications.xml: B1 holds A1 and A2 and the functions F1 to F5; H1 (VL1) and H2 (B2) are composed by A1.
// another-ssd-with-a-header-holding-nothing.xml: S9/VL9 holding the empty bays B9 and B8.

const TO_VL9: SsdCopyCase = {
	verb: 'ssd',
	ref: B1,
	anchor: ref('VoltageLevel', 't-vl9'),
}
const TO_VL2: SsdCopyCase = { verb: 'ssd', ref: B1, anchor: ref('VoltageLevel', 'vl2') }
const COPY_IN_VL9 = '//default:VoltageLevel[@name="VL9"]/default:Bay[@name="B1"]'

/** The consumer asks for a new role in place of RV. */
const RV_CREATED: Resolution = { mappings: new Map([['rv', { create: { name: 'RV9' } }]]) }

/** Each role row of the report, read for a person: its id and whether it offers a creation. */
function describeRoleRows(report: DiffReport): string[] {
	return report.instances
		.flatMap((instance) => instance.mappings)
		.filter((mapping) => mapping.tagName === 'AllocationRole')
		.map((mapping) => `${mapping.id} canCreate=${mapping.canCreate}`)
		.sort()
}

/** Apply a copy as the report lists it and commit: what the apply returned. */
async function applyBayCopy(params: {
	document: Scl.Document
	sourceQuery: Core.Query<Config>
	copy: SsdCopyCase
}): Promise<ApplyResult | undefined> {
	const { document, sourceQuery, copy } = params
	const report = await document.query.lifecycle.report(copyTarget({ sourceQuery, copy }))
	let applied: ApplyResult | undefined
	await document.transaction(async function applyTheCopy(tx) {
		applied = await tx.lifecycle.apply({ ...copyTarget({ sourceQuery, copy }), report })
	})
	return applied
}

// An Application of the Bay brings the role it names: the copy in another document creates it, and the copied
// AllocationRoleRef names it.
describe('bay copy from another document - the role an application of the Bay names', () => {
	type CopiedCase = SclTest.BaseXmlTestCase & { targetXml: string }

	const testCases: SclTest.TestCases<CopiedCase> = {
		// R sits on VL1, which the target does not hold
		'B1 holding A1 naming R of VL1 to VL9 of another document → R created naming the copy of F1, the copied AllocationRoleRef naming it':
			{
				sourceXml: roleXml,
				targetXml: holdingNothingXml,
				expectedQueries: [
					'//v2019C1:AllocationRole[@name="R"]/v2019C1:FunctionRef[@function="S9/VL9/B1/F1"]',
					`${COPY_IN_VL9}//v2019C1:Application[@name="A1"]/v2019C1:AllocationRoleRef[@allocationRoleUuid = //v2019C1:AllocationRole[@name="R"]/@uuid]`,
				],
				unexpectedQueries: ['//v2019C1:AllocationRoleRef[@allocationRoleUuid="r"]'],
			},
	}

	async function act({
		source,
		target,
	}: SclTest.ActParams<CopiedCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		await applyBayCopy({ document: target, sourceQuery: source.query, copy: TO_VL9 })
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// A Function copied standalone joins the roles allocating the original and creates none: the report offers no creation.
describe('bay copy - the role rows of a standalone function, reported', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		// RV allocates F1, which sits on VL1; the copy lands under VL2
		'B1 to VL2 → the row of RV offers no creation': { sourceXml: sharedXml },
	}

	async function act({ source }: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<void> {
		const report = await reportCopy({ document: source, copy: TO_VL2 })
		expect(describeRoleRows(report)).toEqual(['rv canCreate=false'])
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// The apply refuses the creation the report does not offer, nothing written.
describe('bay copy - the role created for a standalone function, applied', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		'B1 to VL2, RV to be created as RV9 → OPTION_NOT_AVAILABLE, nothing written': {
			sourceXml: sharedXml,
			unexpectedQueries: [
				'//default:VoltageLevel[@name="VL2"]/default:Bay',
				'//v2019C1:AllocationRole[@name="RV9"]',
			],
		},
	}

	async function act({
		source,
	}: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<SclTest.ActResult> {
		const report = await reportCopy({ document: source, copy: TO_VL2 })
		const refused = source
			.transaction(async function applyTheCopy(tx) {
				await tx.lifecycle.apply({
					...copyTarget({ sourceQuery: source.query, copy: TO_VL2 }),
					report,
					resolution: RV_CREATED,
				})
			})
			.then(() => 'committed', keyOf)
		await expect(refused).resolves.toBe('OPTION_NOT_AVAILABLE')
		return { assertOn: 'source' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// The effective report of the apply: every group carries what the apply wrote.
describe('bay copy - the effective report the apply returns', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		'B1 beside itself, A1 composing H1 and H2 outside → every group of the effective report carries its applied element':
			{ sourceXml: applicationsXml },
	}

	async function act({ source }: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<void> {
		const result = await applyBayCopy({
			document: source,
			sourceQuery: source.query,
			copy: B1_IN_VL1,
		})
		if (!result) throw new Error('the copy was not applied')
		const missing = result.report.instances
			.flatMap((instance) => instance.groups)
			.filter((group) => !group.primary.appliedRef)
			.map((group) => group.id)
		expect(missing).toEqual([])
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// The roots of the apply: what the copy placed.
describe('bay copy - the roots the apply returns', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		'B1 beside itself → the roots list the copied applications and the copied functions': {
			sourceXml: applicationsXml,
		},
	}

	async function act({ source }: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<void> {
		const result = await applyBayCopy({
			document: source,
			sourceQuery: source.query,
			copy: B1_IN_VL1,
		})
		if (!result) throw new Error('the copy was not applied')
		const { instances } = result
		if (instances.verb !== 'ssd') throw new Error('an ssd copy returns the ssd roots')
		async function nameOf(root: { ref: Scl.Ref<Scl.ElementsOf> }): Promise<string> {
			const name = await source.query.getAttribute(root.ref as Scl.Ref<'Function'>, {
				name: 'name',
			})
			return String(name)
		}
		const applicationNames = await Promise.all(instances.applications.map(nameOf))
		const functionNames = await Promise.all(instances.functions.map(nameOf))
		expect(applicationNames.sort()).toEqual(['A1', 'A2'])
		expect(functionNames.sort()).toEqual(['F1', 'F2', 'F3', 'F4', 'F5', 'H1_1', 'H2_1'])
	}

	runSclTestCases.withoutExport({ testCases, act })
})
