import { applyCopyFrom, keyOf } from './copy-helpers'
import { COPY } from './copy-helpers.constants'
import cidXml from './fixtures/a-cid-holding-one-ied.xml?raw'
import icdXml from './fixtures/an-icd-holding-one-ied.xml?raw'
import iidXml from './fixtures/an-iid-holding-one-ied.xml?raw'
import isdXml from './fixtures/an-isd-holding-an-ied.xml?raw'
import iedsXml from './fixtures/ieds-to-copy.scd.xml?raw'
import { iedNamed } from './ied-copy-helpers'
import { PROJECT_ROOT } from './ied-copy-helpers.constants'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { Config, Scl } from '@/v2019C1/config'
import type { LifecycleReportParams } from '@/v2019C1/extensions/lifecycle/contract.types'
import type { DiffReport } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'
import type * as Core from '@dialecte/core'

// ieds-to-copy.scd.xml: an SCD holding P1, P2, P6..P9. The device files hold one IED each (the ICD, TEMPLATE; the IID and
// the CID, P3); the ISD holds the specification IED S1.

const DEVICE_ROOT = { tagName: 'SCL', id: 'device' } as const satisfies Scl.Ref<'SCL'>
function notOffered(option: string, value: string): { key: string; meta: unknown } {
	return { key: 'OPTION_NOT_AVAILABLE', meta: { option, value } }
}

// A device file holds exactly one IED: a copy into one is refused; a copy reads a project document only, so a device file
// as the source is refused too; a project document of several IEDs, an ISD included, takes the copy.
describe('ied copy - refused by the documents it reads and writes', () => {
	type RefusedCase = SclTest.BaseXmlTestCase & {
		/** The document the copy is pasted into; the case's `sourceXml` is the one it is read from. */
		targetXml: string
		iedId: string
		anchor: Scl.Ref<'SCL'>
		expected: { key: string; meta?: unknown }
	}

	const testCases: SclTest.TestCases<RefusedCase> = {
		// P2 copied into an ICD
		'P2 copied into an ICD → OPTION_NOT_AVAILABLE, the target holds one IED': {
			sourceXml: iedsXml,
			targetXml: icdXml,
			iedId: 'p2',
			anchor: DEVICE_ROOT,
			expected: notOffered('target', 'ICD'),
		},
		// P2 copied into an IID
		'P2 copied into an IID → OPTION_NOT_AVAILABLE, the target holds one IED': {
			sourceXml: iedsXml,
			targetXml: iidXml,
			iedId: 'p2',
			anchor: DEVICE_ROOT,
			expected: notOffered('target', 'IID'),
		},
		// P2 copied into a CID
		'P2 copied into a CID → OPTION_NOT_AVAILABLE, the target holds one IED': {
			sourceXml: iedsXml,
			targetXml: cidXml,
			iedId: 'p2',
			anchor: DEVICE_ROOT,
			expected: notOffered('target', 'CID'),
		},
		// TEMPLATE of an ICD copied into an SCD
		'TEMPLATE of an ICD copied into an SCD → OPTION_NOT_AVAILABLE, a device file is placed with instantiate or fork':
			{
				sourceXml: icdXml,
				targetXml: iedsXml,
				iedId: 'template',
				anchor: PROJECT_ROOT,
				expected: notOffered('source', 'ICD'),
			},
		// P3 of an IID copied into an SCD
		'P3 of an IID copied into an SCD → OPTION_NOT_AVAILABLE, source IID': {
			sourceXml: iidXml,
			targetXml: iedsXml,
			iedId: 'p3',
			anchor: PROJECT_ROOT,
			expected: notOffered('source', 'IID'),
		},
		// P3 of a CID copied into an SCD
		'P3 of a CID copied into an SCD → OPTION_NOT_AVAILABLE, source CID': {
			sourceXml: cidXml,
			targetXml: iedsXml,
			iedId: 'p3',
			anchor: PROJECT_ROOT,
			expected: notOffered('source', 'CID'),
		},
		// S1 of an ISD copied into an SCD
		'S1 of an ISD copied into an SCD → OPTION_NOT_AVAILABLE, source ISD (placed with instantiate)':
			{
				sourceXml: isdXml,
				targetXml: iedsXml,
				iedId: 's1',
				anchor: PROJECT_ROOT,
				expected: notOffered('source', 'ISD'),
			},
		// P2 copied under a Bay
		'P2 copied under a Bay → INVALID_PARENT_CHILD, an IED sits under the SCL root': {
			sourceXml: iedsXml,
			targetXml: iedsXml,
			iedId: 'p2',
			anchor: { tagName: 'Bay', id: 'b1' } as unknown as Scl.Ref<'SCL'>,
			expected: { key: 'INVALID_PARENT_CHILD' },
		},
	}

	async function act({ testCase, source, target }: SclTest.ActParams<RefusedCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const params = copyOfIed({
			sourceQuery: source.query,
			id: testCase.iedId,
			anchor: testCase.anchor,
		})
		const reported = target.query.lifecycle.report(params).then(() => 'reported', refusedWith)
		const applied = target
			.transaction(async function applyTheCopy(tx) {
				await tx.lifecycle.apply({ ...params, report: AN_EMPTY_REPORT })
			})
			.then(() => 'applied', refusedWith)
		await expect(Promise.all([reported, applied])).resolves.toMatchObject([
			testCase.expected,
			testCase.expected,
		])
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// A project document of several IEDs takes the copy: an ISD is a specification of a system, not one device.
describe('ied copy - an ISD takes the copy', () => {
	type IsdCase = SclTest.BaseXmlTestCase & { targetXml: string }

	const testCases: SclTest.TestCases<IsdCase> = {
		// P2 copied into an ISD
		'P2 copied into an ISD → committed, P2 and S1 in the ISD': {
			sourceXml: iedsXml,
			targetXml: isdXml,
			expectedQueries: [iedNamed('P2'), iedNamed('S1')],
		},
	}

	async function act({ source, target }: SclTest.ActParams<IsdCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		await expect(
			applyCopyFrom({
				target,
				sourceQuery: source.query,
				copy: { verb: 'ied', ref: { tagName: 'IED', id: 'p2' }, anchor: DEVICE_ROOT },
			}),
		).resolves.toBe('committed')
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// A name the consumer asked not to be numbered, taken, refuses the apply.
describe('ied copy - a taken name refused', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		// P2 is the name the copy would take, held already
		'P2 beside itself, collisions refused, applied with the name P2 → IED_NAME_TAKEN': {
			sourceXml: iedsXml,
		},
	}

	async function act({ source }: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<void> {
		const params = copyOfIed({
			sourceQuery: source.query,
			id: 'p2',
			anchor: PROJECT_ROOT,
			collisions: 'refuse',
		})
		const refused = source.query.lifecycle
			.report(params)
			.then(function thenApply(report) {
				return source.transaction(async function applyTheCopy(tx) {
					await tx.lifecycle.apply({ ...params, report })
				})
			})
			.then(() => 'applied', keyOf)
		await expect(refused).resolves.toBe('IED_NAME_TAKEN')
	}

	runSclTestCases.withoutExport({ testCases, act })
})

/** A report with nothing in it: the refusal at the apply's entry comes before the report is read. */
const AN_EMPTY_REPORT: DiffReport = {
	instances: [],
	needsDecisions: false,
	summary: { added: 0, removed: 0, modified: 0, moved: 0, kept: 0 },
	mappings: [],
	templateInstances: [],
}

/** The copy of an IED, typed loosely: the cases pass refs a caller may get wrong. */
function copyOfIed(params: {
	sourceQuery: Core.Query<Config>
	id: string
	anchor: Scl.Ref<Scl.ElementsOf>
	collisions?: 'refuse'
}): LifecycleReportParams {
	const { id, ...rest } = params
	return {
		verb: 'ied',
		ref: { tagName: 'IED', id },
		scenario: COPY,
		...rest,
	} as unknown as LifecycleReportParams
}

function refusedWith(error: unknown): { key: string; meta: unknown } {
	const refusal = toDialecteError(error)
	return { key: refusal?.key ?? String(error), meta: refusal?.meta }
}
