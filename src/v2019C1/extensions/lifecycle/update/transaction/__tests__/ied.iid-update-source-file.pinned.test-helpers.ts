import { iedNamed, reportOrFail } from '../ied-template-base-test-steps'

import { toDialecteError } from '@dialecte/core'

import {
	importSource,
	onlyIed,
	projectRoot,
} from '@/v2019C1/extensions/lifecycle/apply/ied-placement-test-steps'
import { allGroups } from '@/v2019C1/extensions/lifecycle/engine/diff'
import { openIcdFork } from '@/v2019C1/extensions/lifecycle/layers/ied/icd-fork.test-helpers'
import { readAttribute } from '@/v2019C1/helpers'

import type {
	IidUpdate,
	ListedFiles,
	PinProject,
} from '../ied.iid-update-source-file.pinned.test-cases.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { DecisionMap, DiffReport } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type * as Core from '@dialecte/core'

/** `xml` imported into `project` under `fileName` (its extension sets the open file type) and opened. */
export async function importOpenDocument(params: {
	project: PinProject
	xml: string
	fileName: string
}) {
	const { project, xml, fileName } = params
	const { documentId } = await project.importFile(new File([xml], fileName, { type: 'text/xml' }))
	return project.openDocument(documentId)
}

/** The update of the IED P1 of `query` from the IID `xml`, imported under `P1.iid`. */
export async function iidUpdateOf(params: {
	project: PinProject
	query: Core.Query<Config>
	xml: string
}): Promise<IidUpdate> {
	const { project, query, xml } = params
	const sourceQuery = await importSource({ project, xml, fileName: 'P1.iid' })
	return {
		verb: 'ied',
		scenario: 'fork',
		sourceQuery,
		ref: await onlyIed({ sourceQuery }),
		anchor: await projectRoot(query),
		targetInstance: await iedNamed({ query, name: 'P1' }),
	}
}

/** The report of the update under every-change, then its apply with the decisions `decide` gives. */
export async function reportAndApply(params: {
	target: Pick<ReturnType<PinProject['openDocument']>, 'query' | 'transaction'>
	update: IidUpdate
	decide: (report: DiffReport) => DecisionMap
}): Promise<DiffReport> {
	const { target, update, decide } = params
	const report = await reportOrFail(
		target.query.lifecycle.report({ ...update, decisionPolicy: 'every-change' }),
	)
	await target.transaction(async function applyTheUpdate(tx) {
		await tx.lifecycle.apply({ ...update, report, resolution: { decisions: decide(report) } })
	})
	return report
}

/** What a call is refused with: its error's key and meta; `undefined` when it runs. */
export async function refusalOf(
	call: Promise<unknown>,
): Promise<{ key: string; meta: unknown } | undefined> {
	return call.then(
		() => undefined,
		function toldBy(error: unknown) {
			const refusal = toDialecteError(error)
			if (!refusal) throw error
			return { key: refusal.key, meta: refusal.meta }
		},
	)
}

/** The files the references of a document list, in document order. */
export async function listedFilesOf(params: { query: Core.Query<Config> }): Promise<ListedFiles> {
	const references = await params.query.getRecordsByTagName('SclFileReference')
	return references.map(function lineOf(record) {
		const fileType = readAttribute({ record, name: 'fileType', defaults: 'none' })
		const fileName = readAttribute({ record, name: 'fileName', defaults: 'none' })
		const version = readAttribute({ record, name: 'version', defaults: 'none' })
		const revision = readAttribute({ record, name: 'revision', defaults: 'none' })
		return [fileType, fileName, version, revision].join(' ')
	})
}

/** The uuid an IED holds, `undefined` when it holds none. */
export async function uuidOf(params: {
	query: Core.Query<Config>
	ied: Scl.Ref<'IED'>
}): Promise<string | undefined> {
	const { uuid } = await params.query.getAttributes(params.ied)
	return uuid
}

/**
 * A fork of the other version of an open ICD, its report's first group accepted and every other skipped: the open
 * ICD's document.
 */
export async function forkOpenIcdAcceptingTheFirstGroup(params: {
	project: PinProject
	openXml: string
	otherXml: string
}) {
	const { open, sourceQuery, ref, anchor, targetInstance } = await openIcdFork(params)
	const fork = { verb: 'ied', scenario: 'fork', sourceQuery, ref, anchor, targetInstance } as const
	const report = await open.query.lifecycle.report(fork)
	const decisions: DecisionMap = new Map(
		allGroups(report).map((group, index) => [group.id, index === 0 ? 'accept' : 'skip'] as const),
	)
	await open.transaction(async function applyTheFirstGroup(tx) {
		await tx.lifecycle.apply({ ...fork, report, resolution: { decisions } })
	})
	return open
}
