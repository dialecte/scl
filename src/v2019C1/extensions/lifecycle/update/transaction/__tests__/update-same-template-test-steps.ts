import { toDialecteError } from '@dialecte/core'
import { expect } from 'vitest'

import { allGroups } from '@/v2019C1/extensions/lifecycle/engine/diff'
import { createSclTestProject } from '@/v2019C1/test'

import type {
	SameFileUpdate,
	TemplateUnit,
	UpdateFromSameFileParams,
} from './update-same-template-test-steps.types'
import type { Config } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'

/** The first placement of the template's unit. */
async function placementOf(params: {
	unit: TemplateUnit
	sourceQuery: Core.Query<Config>
	targetQuery: Core.Query<Config>
}) {
	const { unit, sourceQuery, targetQuery } = params
	if (unit.verb === 'ied') {
		const [ied] = await sourceQuery.getRecordsByTagName('IED')
		const root = await targetQuery.getRoot()
		if (!ied) throw new Error('the template holds no IED')
		return {
			verb: 'ied',
			sourceQuery,
			ref: { tagName: 'IED', id: ied.id },
			anchor: { tagName: 'SCL', id: root.id },
			scenario: 'instantiate',
		} as const
	}
	if (unit.verb === 'asd')
		return {
			verb: 'asd',
			sourceQuery,
			ref: { tagName: 'Application', id: unit.unitId },
			anchor: { tagName: 'Substation', id: unit.anchorId },
			scenario: 'instantiate',
		} as const
	return {
		verb: 'fsd',
		sourceQuery,
		ref: { tagName: 'Function', id: unit.unitId },
		anchor: { tagName: 'Bay', id: unit.anchorId },
		scenario: 'instantiate',
	} as const
}

/** The update of what the first placement put in the project: the same unit, its instance named for an IED. */
async function updateOf(params: {
	unit: TemplateUnit
	sourceQuery: Core.Query<Config>
	targetQuery: Core.Query<Config>
}) {
	const { targetQuery } = params
	const placement = await placementOf(params)
	if (placement.verb === 'ied') {
		const [instance] = await targetQuery.getRecordsByTagName('IED')
		if (!instance) throw new Error('the placement wrote no IED')
		return {
			...placement,
			scenario: 'template',
			targetInstance: { tagName: 'IED', id: instance.id },
		} as const
	}
	return { ...placement, scenario: 'template' } as const
}

/**
 * Places the template in the project, lets the case edit either side, then reports and applies an update from that
 * same template: what a user gets from updating an instance with the file it was placed from.
 */
export async function updateFromSameFile(
	params: UpdateFromSameFileParams,
): Promise<SameFileUpdate> {
	const { unit, sourceXml, targetXml, editProject, editTemplate } = params
	const isTemplateIed = unit.verb === 'ied'
	const { project, source, target } = await createSclTestProject({
		// an IED template is read from its own file (an ISD), imported beside the project below
		sourceXml: isTemplateIed ? targetXml : sourceXml,
		targetXml,
		allowIncoherentReferences: 'a placeholder names a process resource the case does not hold',
	})
	if (!target) throw new Error('target required')
	const targetDocument = target.document
	const imported = isTemplateIed
		? await project.importFile(new File([sourceXml], 'Template.isd', { type: 'text/xml' }))
		: undefined
	const sourceDocument = imported ? project.openDocument(imported.documentId) : source.document
	async function exportOf(): Promise<string> {
		const exported = await project.export({ documentId: targetDocument.documentId, indent: false })
		return exported.file.text()
	}

	const placement = await placementOf({
		unit,
		sourceQuery: sourceDocument.query,
		targetQuery: targetDocument.query,
	})
	const placed = await targetDocument.query.lifecycle.report(placement)
	await targetDocument.transaction(async function place(tx) {
		await tx.lifecycle.apply({ ...placement, report: placed, resolution: { decisions: new Map() } })
	})
	if (editProject) {
		await targetDocument.transaction(async function editTheProject(tx) {
			await editProject({ query: targetDocument.query, tx })
		})
	}
	if (editTemplate) {
		await sourceDocument.transaction(async function editTheTemplate(tx) {
			await editTemplate({ query: sourceDocument.query, tx })
		})
	}
	const before = await exportOf()

	const update = await updateOf({
		unit,
		sourceQuery: sourceDocument.query,
		targetQuery: targetDocument.query,
	})
	const report = await targetDocument.query.lifecycle.report(update)
	const groups = allGroups(report)
	let operations = 0
	let error: string | undefined
	let errorCode: string | undefined
	try {
		await targetDocument.transaction(async function applyUpdate(tx) {
			await tx.lifecycle.apply({
				...update,
				report,
				resolution: {
					decisions: new Map(),
				},
			})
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
