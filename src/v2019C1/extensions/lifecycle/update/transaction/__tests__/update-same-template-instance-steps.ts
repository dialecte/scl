import { toDialecteError } from '@dialecte/core'

import { allGroups } from '@/v2019C1/extensions/lifecycle/engine/diff'
import { createSclTestProject } from '@/v2019C1/test'

import type { SameFileUpdate } from './update-same-template-test-steps.types'

/**
 * Updates the function a project already holds from its template, the two documents given whole: the project's copy
 * pairs with the template by the template uuids it carries, and its file reference names that template. The template's
 * function is `function`, the project's bay `p-bay`.
 */
export async function updatePlacedFunction(params: {
	sourceXml: string
	targetXml: string
}): Promise<SameFileUpdate> {
	const { project, source, target } = await createSclTestProject({
		...params,
		allowIncoherentReferences:
			'the variables of the cases name a logical node the case may not hold',
	})
	if (!target) throw new Error('target required')
	async function exportOf(): Promise<string> {
		const exported = await project.export({
			documentId: target?.document.documentId ?? '',
			indent: false,
		})
		return exported.file.text()
	}
	const lifecycle = {
		verb: 'fsd',
		sourceQuery: source.document.query,
		ref: { tagName: 'Function', id: 'function' },
		anchor: { tagName: 'Bay', id: 'p-bay' },
		scenario: 'template',
	} as const
	const before = await exportOf()
	const report = await target.document.query.lifecycle.report(lifecycle)
	const groups = allGroups(report)
	let operations = 0
	let error: string | undefined
	let errorCode: string | undefined
	try {
		await target.document.transaction(async function applyUpdate(tx) {
			await tx.lifecycle.apply({ ...lifecycle, report, resolution: { decisions: new Map() } })
			operations = tx.getStagedOperations().length
		})
	} catch (caught) {
		error = caught instanceof Error ? caught.message : String(caught)
		errorCode = toDialecteError(caught)?.code
	}
	return {
		groups: groups.map((group) => `${group.primary.change} ${group.primary.tagName}`),
		warnings: (report.warnings ?? []).map((warning) => warning.code),
		operations,
		error,
		errorCode,
		before,
		after: await exportOf(),
	}
}
