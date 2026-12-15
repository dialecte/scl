import { iedNamed } from '../ied-template-base-test-steps'
import { everyGroup } from '../ied-vendor-private-test-steps'
import {
	ICD_REFERENCE,
	IID_FILE_UUID,
	TEMPLATE_FILE_NAME,
	iidReference,
} from '../ied.iid-update-source-file.test.constants'

import { expect } from 'vitest'

import { importSource } from '@/v2019C1/extensions/lifecycle/apply/ied-placement-test-steps'
import { allGroups } from '@/v2019C1/extensions/lifecycle/engine/diff'
import { readAttribute } from '@/v2019C1/helpers'

import type { PinProject } from '../ied.iid-update-source-file.pinned.test-cases.types'
import type { CopyTold, ReadsCase, SsdUpdate } from '../ied.iid-update-source-file.test-cases.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { DiffReport } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { CountedQueryCall } from '@/v2019C1/test/count-query-reads.types'
import type * as Core from '@dialecte/core'

/** The references P1 lists, in the order its list holds them, as `<fileType> <fileName> <fileUuid> <version> <revision>`. */
export async function referencesOf(params: { query: Core.Query<Config> }): Promise<string[]> {
	const { query } = params
	const p1 = await iedNamed({ query, name: 'P1' })
	const lists = await query.getChildren(p1, 'IEDSourceFiles')
	const references = await Promise.all(
		lists.map((list) => query.getChildren(list, 'SclFileReference')),
	)
	return references.flat().map(function lineOf(record) {
		return [
			heldOf({ record, name: 'fileType' }),
			heldOf({ record, name: 'fileName' }),
			heldOf({ record, name: 'fileUuid' }),
			heldOf({ record, name: 'version' }),
			heldOf({ record, name: 'revision' }),
		].join(' ')
	})
}

/** The uuid the Header of a document holds. */
export async function headerUuidOf(params: {
	query: Core.Query<Config>
}): Promise<string | undefined> {
	const [header] = await params.query.getRecordsByTagName('Header')
	return header ? readAttribute({ record: header, name: 'uuid', defaults: 'none' }) : undefined
}

/** P1's owner and engineering right, as the document holds them. */
export async function ownerAndRightOf(params: {
	query: Core.Query<Config>
	ied: Scl.Ref<'IED'>
}): Promise<string> {
	const { owner, engRight } = await params.query.getAttributes(params.ied)
	return `${owner ?? '-'} ${engRight ?? '-'}`
}

/** The tags of the groups the report lists. */
export function groupTagsOf(report: DiffReport): string[] {
	return allGroups(report).map((group) => group.primary.tagName)
}

/** The attributes of the Header and of every minimum file of a document, one line each, in order. */
export async function headerAndMinimumFilesOf(params: {
	query: Core.Query<Config>
}): Promise<string[]> {
	const headers = await params.query.getRecordsByTagName('Header')
	const files = await params.query.getRecordsByTagName('MinRequestedSCDFile')
	return [...headers, ...files].map(function lineOf(record) {
		return `${record.tagName} ${JSON.stringify(record.attributes)}`
	})
}

/** The calls counted, as `<method>[:<tag the call is asked about>]` each with how many times it was made. */
export function callsByKey(calls: readonly CountedQueryCall[]): Record<string, number> {
	const counted: Record<string, number> = {}
	for (const call of calls) {
		const [first] = call.args
		const tag =
			typeof first === 'string'
				? `:${first}`
				: first && typeof first === 'object' && 'tagName' in first
					? `:${String(first.tagName)}`
					: ''
		const key = `${call.method}${tag}`
		counted[key] = (counted[key] ?? 0) + 1
	}
	return counted
}

/** What the update of the substation template, asked after an IID update, tells of the copies. */
export async function templateCopiesTold(params: {
	project: PinProject
	target: Pick<ReturnType<PinProject['openDocument']>, 'query'>
	templateXml: string
}): Promise<{ lifecycle: SsdUpdate; told: CopyTold }> {
	const { project, target, templateXml } = params
	const { query } = target
	const sourceQuery = await importSource({
		project,
		xml: templateXml,
		fileName: TEMPLATE_FILE_NAME,
	})
	const [bay] = await sourceQuery.getRecordsByTagName('Bay')
	const [voltageLevel] = await query.getRecordsByTagName('VoltageLevel')
	if (!bay || !voltageLevel)
		throw new Error('the template holds no bay or the project no voltage level')
	const lifecycle = {
		verb: 'ssd',
		sourceQuery,
		ref: { tagName: 'Bay', id: bay.id },
		anchor: { tagName: 'VoltageLevel', id: voltageLevel.id },
		scenario: 'template',
	} as const
	const report = await query.lifecycle.report(lifecycle)
	const told = {
		warnings: (report.warnings ?? []).map((warning) => ({
			code: warning.code,
			reason: 'reason' in warning ? String(warning.reason) : undefined,
		})),
	}
	return { lifecycle: { ...lifecycle, report }, told }
}

/** An attribute of a reference, `-` when it holds none. */
function heldOf(params: {
	record: Parameters<typeof readAttribute>[0]['record']
	name: 'fileType' | 'fileName' | 'fileUuid' | 'version' | 'revision'
}): string {
	return readAttribute({ ...params, defaults: 'none' }) || '-'
}

/** The update of the substation template written, every group of its report accepted. */
export async function applyTemplateUpdate(params: {
	target: Pick<ReturnType<PinProject['openDocument']>, 'transaction'>
	update: SsdUpdate
}): Promise<void> {
	const { target, update } = params
	const decisions = everyGroup({ report: update.report, decision: 'accept' })
	await target.transaction(async function updateFromTheTemplate(tx) {
		await tx.lifecycle.apply({ ...update, resolution: { decisions } })
	})
}

/** The IID recorded, and the calls made on it counted as the case says: the total, and the calls of the record by name. */
export async function expectRecordedWithReads(params: {
	target: Pick<ReturnType<PinProject['openDocument']>, 'query'>
	counted: { calls: () => CountedQueryCall[] }
	testCase: ReadsCase
}): Promise<void> {
	const { target, counted, testCase } = params
	const references = await referencesOf({ query: target.query })
	const calls = callsByKey(counted.calls())
	const recordCalls = Object.fromEntries(
		Object.keys(testCase.expectedRecordCalls).map((key) => [key, calls[key] ?? 0]),
	)
	expect({ references, total: counted.calls().length, recordCalls }).toEqual({
		references: [ICD_REFERENCE, iidReference(IID_FILE_UUID, 'A')],
		total: testCase.expectedTotal,
		recordCalls: testCase.expectedRecordCalls,
	})
}
