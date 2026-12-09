import { COPY } from './copy-helpers.constants'
import asdXml from './fixtures/a-asd-holding-no-ied.xml?raw'
import fsdXml from './fixtures/a-fsd-holding-no-ied.xml?raw'
import sedXml from './fixtures/a-sed-holding-an-ied.xml?raw'
import isdXml from './fixtures/an-isd-holding-an-ied.xml?raw'
import iedsXml from './fixtures/ieds-to-copy.scd.xml?raw'
import { PROJECT_ROOT } from './ied-copy-helpers.constants'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { Config, Scl } from '@/v2019C1/config'
import type { LifecycleReportParams } from '@/v2019C1/extensions/lifecycle/contract.types'
import type { DiffReport } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'
import type * as Core from '@dialecte/core'

// ieds-to-copy.scd.xml: an SCD holding P1, P2, P6..P9. an-isd-holding-an-ied.xml: a specification file (Header ISD) holding S1.
// The SED file holds S1 too, only its Header fileType differs; the FSD and ASD files hold functions and no IED, so the id
// the copy names is one the source lacks: the refusal comes from the file type, before any IED is looked up.

const DOCUMENT_ROOT = { tagName: 'SCL', id: 'device' } as const satisfies Scl.Ref<'SCL'>
const NOT_OFFERED = 'OPTION_NOT_AVAILABLE'

function notOffered(option: string, value: string): { key: string; meta: unknown } {
	return { key: NOT_OFFERED, meta: { option, value } }
}

// A specification file takes no copy (target), whichever document the IED is read from; only an SCD or an SSD is read as
// the source of a copy.
describe('ied copy corrections - refused by the file types of the documents', () => {
	type RefusedCase = SclTest.BaseXmlTestCase & {
		/** The document the copy is pasted into; absent: the copy is made inside the case's `sourceXml`. */
		targetXml?: string
		iedId: string
		anchor: Scl.Ref<'SCL'>
		expected: { key: string; meta?: unknown }
	}

	const testCases: SclTest.TestCases<RefusedCase> = {
		// P2 copied into an ISD
		'P2 copied into an ISD → OPTION_NOT_AVAILABLE, the target is a specification file': {
			sourceXml: iedsXml,
			targetXml: isdXml,
			iedId: 'p2',
			anchor: DOCUMENT_ROOT,
			expected: notOffered('target', 'ISD'),
		},
		// S1 copied beside itself in an ISD
		'S1 copied inside an ISD → OPTION_NOT_AVAILABLE, the target is a specification file': {
			sourceXml: isdXml,
			iedId: 's1',
			anchor: DOCUMENT_ROOT,
			expected: notOffered('target', 'ISD'),
		},
		// S1 of a SED copied into an SCD
		'S1 of a SED copied into an SCD → OPTION_NOT_AVAILABLE, source SED': {
			sourceXml: sedXml,
			targetXml: iedsXml,
			iedId: 's1',
			anchor: PROJECT_ROOT,
			expected: notOffered('source', 'SED'),
		},
		// S1 of an FSD copied into an SCD
		'S1 of an FSD copied into an SCD → OPTION_NOT_AVAILABLE, source FSD': {
			sourceXml: fsdXml,
			targetXml: iedsXml,
			iedId: 's1',
			anchor: PROJECT_ROOT,
			expected: notOffered('source', 'FSD'),
		},
		// S1 of an ASD copied into an SCD
		'S1 of an ASD copied into an SCD → OPTION_NOT_AVAILABLE, source ASD': {
			sourceXml: asdXml,
			targetXml: iedsXml,
			iedId: 's1',
			anchor: PROJECT_ROOT,
			expected: notOffered('source', 'ASD'),
		},
	}

	async function act({ testCase, source, target }: SclTest.ActParams<RefusedCase>): Promise<void> {
		const into = target ?? source
		const params = copyOfIed({
			sourceQuery: source.query,
			id: testCase.iedId,
			anchor: testCase.anchor,
		})
		const reported = into.query.lifecycle.report(params).then(() => 'reported', refusedWith)
		const applied = into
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
