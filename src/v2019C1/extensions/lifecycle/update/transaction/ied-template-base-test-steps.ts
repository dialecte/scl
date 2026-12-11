import { expect } from 'vitest'

import {
	importSource,
	onlyIed,
	projectRoot,
} from '@/v2019C1/extensions/lifecycle/apply/ied-placement-test-steps'

import type {
	DecideRequiredParams,
	GroupLine,
	IedNamedParams,
	OpenDocumentParams,
	TemplateBaseUpdateParams,
} from './ied-template-base-test-steps.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { LifecycleTarget } from '@/v2019C1/extensions/lifecycle/contract.types'
import type { DecisionMap, DiffReport } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type * as Core from '@dialecte/core'

/** The steps the tests of an IED update given its base share: the update's descriptor, its report, one decision for all. */

/** The update of the IED from the newer version of the file, given the version it was placed from when the case has one. */
export async function templateBaseUpdate(
	params: TemplateBaseUpdateParams,
): Promise<Extract<LifecycleTarget, { verb: 'ied' }>> {
	const { project, target, sourceXml, baseXml, targetInstance } = params
	const sourceQuery = await importSource({ project, xml: sourceXml, fileName: 'P1.icd' })
	const baseQuery = baseXml
		? await importSource({ project, xml: baseXml, fileName: 'P1-version-1.icd' })
		: undefined
	return {
		verb: 'ied' as const,
		sourceQuery,
		ref: await onlyIed({ sourceQuery }),
		anchor: await projectRoot(target.query),
		targetInstance,
		...(baseQuery ? { baseQuery } : {}),
	}
}

/** The report, or the case fails on the refusal it got instead. */
export async function reportOrFail(reported: Promise<DiffReport>): Promise<DiffReport> {
	return reported.catch(function refused(error: unknown): never {
		return expect.fail(`the report was refused: ${String(error)}`)
	})
}

/** Every group at its suggested action: what the apply does of a group the decisions leave unnamed. */
export function atSuggestedAction(report: DiffReport): DecisionMap {
	return new Map(
		report.instances
			.flatMap((instance) => instance.groups)
			.map((group) => [group.id, group.suggestedAction] as const),
	)
}

/** Every group at its suggested action, but the ones waiting for a decision for `reason`, which take `decision` or are left out. */
export function decideRequired(params: DecideRequiredParams): DecisionMap {
	const { report, reason, decision } = params
	const decisions: DecisionMap = new Map()
	for (const group of report.instances.flatMap((instance) => instance.groups)) {
		if (group.requiresDecision !== reason) decisions.set(group.id, group.suggestedAction)
		else if (decision) decisions.set(group.id, decision)
	}
	return decisions
}

/** What each group of the report is: its change, the tag of its primary, what it waits for. */
export function groupLines(report: DiffReport): GroupLine[] {
	return report.instances
		.flatMap((instance) => instance.groups)
		.map((group) => ({
			change: group.change,
			tagName: group.primary.tagName,
			requiresDecision: group.requiresDecision,
			...(group.primary.notPermitted ? { notPermitted: true as const } : {}),
		}))
}

/** Import a file of the case into the project and open it. */
export async function openDocument(params: OpenDocumentParams): Promise<Core.Query<Config>> {
	const { project, xml, fileName } = params
	const imported = await project.importFile(new File([xml], fileName, { type: 'text/xml' }))
	return project.openDocument(imported.documentId).query
}

/** The IED of a document named so. */
export async function iedNamed(params: IedNamedParams): Promise<Scl.Ref<'IED'>> {
	const [ied] = await params.query.findByAttributes({
		tagName: 'IED',
		attributes: { name: params.name },
	})
	if (!ied) throw new Error(`no IED ${params.name}`)
	return { tagName: 'IED', id: ied.id }
}
