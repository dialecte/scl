import { applyCopyFrom, ref, reportCopyFrom } from './copy-helpers'
import rolesXml from './fixtures/a-function-in-roles.xml?raw'

import { describe, expect } from 'vitest'

import { ALL_XMLNS_NAMESPACES, CUSTOM_RECORD_ID_ATTRIBUTE, runSclTestCases } from '@/v2019C1/test'

import type { CopyCase } from './copy-helpers.types'
import type { DiffReport } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'

// a-function-in-roles.xml: S1/VL1/B1 holds role R (r) allocating F1 (f1) and F3, R2 (r2) allocating F1's SF1, category C1.
// The target below: S9/VL9/B9 holds a role named R of another uuid (record t-r-other) allocating F0, nothing else.

const id = CUSTOM_RECORD_ID_ATTRIBUTE
const ns = ALL_XMLNS_NAMESPACES

const roleOfAnotherUuidXml = /* xml */ `
	<SCL ${ns} ${id}="target">
		<Substation name="S9" ${id}="t-s9">
			<VoltageLevel name="VL9" ${id}="t-vl9">
				<Bay name="B9" ${id}="t-b9">
					<Private type="eIEC61850-6-100" ${id}="t-b9-private">
						<eIEC61850-6-100:AllocationRole name="R" uuid="r-other" ${id}="t-r-other">
							<eIEC61850-6-100:FunctionRef function="S9/VL9/B9/F0" functionUuid="f0" ${id}="t-r-other-f0"/>
						</eIEC61850-6-100:AllocationRole>
					</Private>
					<Function name="F0" uuid="f0" ${id}="t-f0"/>
				</Bay>
			</VoltageLevel>
		</Substation>
	</SCL>
`

const F1_TO_B9: CopyCase = { verb: 'fsd', ref: ref('Function', 'f1'), anchor: ref('Bay', 't-b9') }

// Across documents a role of the same name where the copy lands is the one it joins, as the report says: report == apply.
describe('copy from another document - a role of the same name, another uuid', () => {
	type RoleCase = SclTest.BaseXmlTestCase & { targetXml: string; row: string }

	const testCases: SclTest.TestCases<RoleCase> = {
		'F1 in roles to B9 holding an R of another uuid → R onto it by name, open; that R allocates the copy':
			{
				sourceXml: rolesXml,
				targetXml: roleOfAnotherUuidXml,
				row: 'AllocationRole r → t-r-other (name) open',
				expectedQueries: [
					'//default:Bay[@name="B9"]//v2019C1:AllocationRole[@uuid="r-other"]/v2019C1:FunctionRef[@function="S9/VL9/B9/F1"]',
				],
				unexpectedQueries: ['//v2019C1:AllocationRole[not(@uuid="r-other")]'],
			},
	}

	async function act({
		testCase,
		source,
		target,
	}: SclTest.ActParams<RoleCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		const params = { target, sourceQuery: source.query, copy: F1_TO_B9 }
		const joined = reportCopyFrom(params).then(async function thenApply(report) {
			return { row: describeRoleRow(report), applied: await applyCopyFrom(params) }
		})
		await expect(joined).resolves.toEqual({ row: testCase.row, applied: 'committed' })
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

/** The row of the source role R: landing, why, locked or open. */
function describeRoleRow(report: DiffReport): string {
	const row = report.instances
		.flatMap((instance) => instance.mappings)
		.find((mapping) => mapping.kind === 'shared' && mapping.id === 'r')
	if (!row) return 'no row'
	const landing = row.mapping && 'existing' in row.mapping ? row.mapping.existing.id : 'create'
	return `${row.tagName} ${row.id} → ${landing} (${row.reason}) ${row.locked ? 'locked' : 'open'}`
}
