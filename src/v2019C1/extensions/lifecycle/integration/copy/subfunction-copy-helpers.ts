import { applyCopy } from './copy-helpers'
import { SF1 } from './subfunction-copy.constants'

import { toDialecteError } from '@dialecte/core'
import { expect } from 'vitest'

import type { CopyCase, CopyParams } from './copy-helpers.types'
import type { DiffReport } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'

export function toAnchor(anchor: CopyCase['anchor']): CopyCase {
	return { verb: 'fsd', ref: SF1, anchor }
}

/** The groups the report lists: its change, the source id and the tag of its primary. */
function describeGroups(report: DiffReport): string[] {
	return report.instances
		.flatMap((instance) => instance.groups)
		.filter((group) => group.kind !== 'references')
		.map((group) => `${group.change} ${group.primary.sourceRef?.id} as ${group.primary.tagName}`)
		.sort()
}

/** The shared rows of the report: the element, where it lands and whether the row is locked. */
function describeRows(report: DiffReport): string[] {
	return report.instances
		.flatMap((instance) => instance.mappings)
		.filter((mapping) => mapping.kind === 'shared')
		.map(function describeRow(mapping) {
			const landing =
				mapping.mapping && 'existing' in mapping.mapping ? mapping.mapping.existing.id : 'create'
			return `${mapping.tagName} ${mapping.id} → ${landing} ${mapping.locked ? 'locked' : 'open'}`
		})
		.sort()
}

/** A report a copy is expected to give, its refusal an assertion failure rather than an error thrown. */
export async function expectReported(reporting: Promise<DiffReport>): Promise<DiffReport> {
	const outcome = await reporting.then(
		(report) => ({ report, refusal: undefined as string | undefined }),
		(error: unknown) => ({
			report: undefined,
			refusal: toDialecteError(error)?.key ?? String(error),
		}),
	)
	expect(outcome.refusal).toBeUndefined()
	return outcome.report as DiffReport
}

/** The refusals the report lists: the key, a reference refusal with its code, reason and where it points. */
export function describeRefusals(report: DiffReport): string[] {
	return (report.refusals ?? []).map(function describeRefusal(refusal) {
		if (refusal.key !== 'REFERENCE_INCOHERENT') return refusal.key
		const { reason, reference, uuidAttribute } = refusal.meta
		return `${refusal.code} ${reason} ${reference.tagName}#${reference.id} ${uuidAttribute}`
	})
}

/** The names the report finds taken where the copy lands: the constraint, who holds it, the name proposed. */
export function describeKeysTaken(report: DiffReport): string[] {
	return report.instances
		.flatMap((instance) => instance.groups)
		.flatMap((group) => (group.keyTaken ? [group.keyTaken] : []))
		.map(
			(key) =>
				`${key.constraint} ${key.takenBy.tagName} ${key.takenBy.id} → ${JSON.stringify(key.proposed)}`,
		)
}

/** What a report refused with: the key and meta of the error, or `reported` when it did not refuse. */
export function refusalOf(reporting: Promise<DiffReport>): Promise<unknown> {
	return reporting.then(
		() => 'reported',
		(error: unknown) => {
			const refusal = toDialecteError(error)
			return { key: refusal?.key, meta: refusal?.meta }
		},
	)
}

/** The copy to apply to the source document of a test, and the outcome it is expected to give. */
type ApplyCopyOnSourceParams = Pick<CopyParams, 'copy' | 'decide' | 'resolution'> & {
	source: SclTest.ActParams<SclTest.BaseXmlTestCase>['source']
	expected?: string
}

/** Apply a copy to the source document, expecting the outcome it gives (committed unless told), and assert on it. */
export async function applyCopyOnSource(
	params: ApplyCopyOnSourceParams,
): Promise<SclTest.ActResult> {
	const { source, expected = 'committed', ...copy } = params
	await expect(applyCopy({ document: source, ...copy })).resolves.toBe(expected)
	return { assertOn: 'source' }
}

/** The groups and the shared rows the report lists. */
export function describeReport(report: DiffReport): { groups: string[]; rows: string[] } {
	return { groups: describeGroups(report), rows: describeRows(report) }
}
