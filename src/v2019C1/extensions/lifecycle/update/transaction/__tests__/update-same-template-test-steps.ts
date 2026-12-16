import { expect } from 'vitest'

import { allGroups } from '@/v2019C1/extensions/lifecycle/engine/diff'
import { createSclTestProject } from '@/v2019C1/test'

import type {
	SameFileUpdate,
	UpdateFromSameFileParams,
} from './update-same-template-test-steps.types'
import type { Config } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'

/** The lifecycle target of the template's unit, for the verb the case updates through. */
function targetOf(params: {
	verb: UpdateFromSameFileParams['verb']
	sourceQuery: Core.Query<Config>
	unitId: string
	anchor: UpdateFromSameFileParams['anchor']
}) {
	const { verb, sourceQuery, unitId, anchor } = params
	if (verb === 'asd')
		return { verb, sourceQuery, ref: { tagName: 'Application', id: unitId }, anchor } as const
	return { verb, sourceQuery, ref: { tagName: 'Function', id: unitId }, anchor } as const
}

/**
 * Places the template in the project, lets the case edit either side, then reports and applies an update from that
 * same template: what a user gets from updating an instance with the file it was placed from.
 */
export async function updateFromSameFile(
	params: UpdateFromSameFileParams,
): Promise<SameFileUpdate> {
	const { verb, sourceXml, targetXml, unitId, anchor, editProject, editTemplate } = params
	const { project, source, target } = await createSclTestProject({
		sourceXml,
		targetXml,
		allowIncoherentReferences: 'a placeholder names a process resource the case does not hold',
	})
	if (!target) throw new Error('target required')
	const targetDocument = target.document
	const lifecycle = targetOf({ verb, sourceQuery: source.document.query, unitId, anchor })
	async function exportOf(): Promise<string> {
		const exported = await project.export({ documentId: targetDocument.documentId, indent: false })
		return exported.file.text()
	}

	const placement = await targetDocument.query.lifecycle.report({
		...lifecycle,
		scenario: 'instantiate',
	})
	await targetDocument.transaction(async function place(tx) {
		await tx.lifecycle.apply({
			...lifecycle,
			scenario: 'instantiate',
			report: placement,
			resolution: { decisions: new Map() },
		})
	})
	if (editProject) {
		await targetDocument.transaction(async function editTheProject(tx) {
			await editProject({ query: targetDocument.query, tx })
		})
	}
	if (editTemplate) {
		await source.document.transaction(async function editTheTemplate(tx) {
			await editTemplate({ query: source.document.query, tx })
		})
	}
	const before = await exportOf()

	const report = await targetDocument.query.lifecycle.report({
		...lifecycle,
		scenario: 'template',
	})
	const groups = allGroups(report)
	let operations = 0
	let error: string | undefined
	try {
		await targetDocument.transaction(async function update(tx) {
			await tx.lifecycle.apply({
				...lifecycle,
				scenario: 'template',
				report,
				resolution: {
					decisions: new Map(params.acceptEvery ? groups.map((group) => [group.id, 'accept']) : []),
				},
			})
			operations = tx.getStagedOperations().length
		})
	} catch (caught) {
		error = caught instanceof Error ? caught.message : String(caught)
	}
	return {
		groups: groups.map((group) => `${group.primary.change} ${group.primary.tagName}`),
		warnings: (report.warnings ?? []).map((warning) => warning.code),
		operations,
		error,
		before,
		after: await exportOf(),
	}
}

/** What a same-file update offers when it has nothing to offer: no group, no operation, no warning, no change. */
export function expectNothingOffered(update: SameFileUpdate): void {
	expect({
		groups: update.groups,
		operations: update.operations,
		warnings: update.warnings,
		error: update.error,
		unchanged: update.after === update.before,
	}).toEqual({ groups: [], operations: 0, warnings: [], error: undefined, unchanged: true })
}
