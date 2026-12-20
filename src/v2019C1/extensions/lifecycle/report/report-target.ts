import { IED_SOURCE_EXTENSIONS, SSD_SOURCE_EXTENSIONS } from './report-target.constants'

import { findInstancesByTemplateUuid } from '@/v2019C1/extensions/lifecycle/instance'
import { resolveIedCollisions } from '@/v2019C1/extensions/lifecycle/layers/ied/ied-name-collision'
import { scenarioPolicy } from '@/v2019C1/extensions/lifecycle/scenario-policy'
import { readSourceFileType } from '@/v2019C1/extensions/lifecycle/source-file-type'
import { IED_ROOT_TAG } from '@/v2019C1/extensions/lifecycle/source-root/source-root.constants'

import type { Config, Scl } from '@/v2019C1/config'
import type {
	LifecycleScenario,
	LifecycleTarget,
} from '@/v2019C1/extensions/lifecycle/contract.types'
import type {
	ReportedElement,
	ReportedLanding,
	ReportTarget,
} from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { ConnectionLandings } from '@/v2019C1/extensions/lifecycle/layers/ied/connection-landings.types'
import type { SclFileType } from '@/v2019C1/extensions/reference/transaction'
import type * as Core from '@dialecte/core'
import type { AnyRefOrRecord, AnyTrackedRecord } from '@dialecte/core'

/**
 * The target a report is made for, read from the target it is asked for and the documents: what `apply` compares the
 * report with. The operation is the one asked for; when none is, an ICD's IED follows
 * `query.lifecycle.scenarioOf`: `instantiate` (a new IED) with no `targetInstance`, `template` (the update of the IED it
 * names) with one; any other target is `template`. A resolved `instantiate` names the IEDs the project holds placed from
 * the source (`placedFrom`), so a report applied once more is told stale. For an IED or a substation template, the type of file
 * the source is, read from its extension: an extension it is not placed from is refused with `OPTION_NOT_AVAILABLE`
 * (a substation template is placed from an SSD or an SCD, see `SSD_TEMPLATE_FILE_TYPES`). For an IED, or the IEDs a
 * substation template carries, what a first placement does with a taken name, asked or the scenario's default.
 */
export async function reportTargetOf(
	query: Core.Query<Config>,
	target: LifecycleTarget,
): Promise<ReportTarget> {
	const { id: document } = await query.getDocumentInfo()
	const { id: source } = await target.sourceQuery.getDocumentInfo()
	const base = target.baseQuery ? (await target.baseQuery.getDocumentInfo()).id : undefined
	const fileType = await sourceFileType(target)
	const scenario = target.scenario ?? defaultScenario({ target, fileType })
	const placedFrom =
		target.scenario === undefined && scenario === 'instantiate'
			? await placedFromSource(query, target)
			: undefined
	const collisions =
		target.verb === 'ied' || target.verb === 'ssd'
			? resolveIedCollisions({
					collisions: target.collisions,
					placementIdentity: scenarioPolicy({ scenario }).placementIdentity,
				})
			: undefined
	return {
		document,
		source,
		...(base ? { base } : {}),
		verb: target.verb,
		ref: reportedElement(target.ref),
		anchor: reportedElement(target.anchor),
		scenario,
		...(target.targetInstance ? { targetInstance: reportedElement(target.targetInstance) } : {}),
		...(fileType ? { fileType } : {}),
		...(collisions ? { collisions } : {}),
		...(placedFrom ? { placedFrom } : {}),
		...reportedLandings(target.verb === 'ied' ? target : {}),
	}
}

/**
 * The operation a target asking none runs: an ICD's IED is a new IED unless `targetInstance` names the one it updates,
 * as `query.lifecycle.scenarioOf` answers for a project; any other target is the update of the IEDs placed from it.
 */
function defaultScenario(params: {
	target: LifecycleTarget
	fileType: SclFileType | undefined
}): LifecycleScenario {
	const { target, fileType } = params
	if (target.verb !== 'ied' || fileType !== 'ICD') return 'template'
	return target.targetInstance ? 'template' : 'instantiate'
}

/** The record ids of the IEDs the project holds placed from the source IED (its `templateUuid`), in a stable order. */
async function placedFromSource(
	query: Core.Query<Config>,
	target: LifecycleTarget,
): Promise<string[]> {
	const placed = await iedsPlacedFrom(query, target)
	return placed.map((ied) => ied.id).toSorted()
}

/** The IEDs the project holds placed from the source IED: those whose `templateUuid` is its uuid. */
export async function iedsPlacedFrom(
	query: Core.Query<Config>,
	target: LifecycleTarget,
): Promise<AnyTrackedRecord[]> {
	const { uuid: sourceUuid } = await target.sourceQuery.getAttributes(target.ref as Scl.Ref<'IED'>)
	if (!sourceUuid) return []
	return findInstancesByTemplateUuid(query, { tagName: IED_ROOT_TAG, sourceUuid })
}

/**
 * The type of file an IED or a substation template is placed from, read from the source's extension: another extension
 * is refused. `undefined` for another verb.
 */
async function sourceFileType(target: LifecycleTarget): Promise<SclFileType | undefined> {
	switch (target.verb) {
		case 'ied':
			// a copy reads a project document, whatever its extension: no type of file it is placed from
			if (target.scenario === 'copy') return undefined
			return readSourceFileType(target.sourceQuery, {
				accepted: IED_SOURCE_EXTENSIONS,
				operation: 'report (ied)',
			})
		case 'ssd':
			// a copy reads a project document, whatever its extension: no type of file it is placed from
			if (target.scenario === 'copy') return undefined
			return readSourceFileType(target.sourceQuery, {
				accepted: SSD_SOURCE_EXTENSIONS,
				operation: 'report (ssd)',
			})
		case 'fsd':
		case 'asd':
			return undefined
	}
}

/** An element as a report names it: its tag and record id. */
export function reportedElement(element: AnyRefOrRecord): ReportedElement {
	return { tagName: element.tagName, id: element.id }
}

/**
 * The connection landings and left-out an IED's target asks, as a report records them: sorted, so the order they are
 * given in tells nothing; absent when none is asked.
 */
export function reportedLandings(target: {
	connectionLandings?: ConnectionLandings
	leftOut?: ReadonlySet<string>
}): Pick<ReportTarget, 'connectionLandings' | 'leftOut'> {
	const landings: ReportedLanding[] = [...(target.connectionLandings ?? [])]
		.map(([id, landing]) =>
			'existing' in landing
				? { id, existing: reportedElement(landing.existing) }
				: { id, create: landing.create.name },
		)
		.sort((a, b) => a.id.localeCompare(b.id))
	const leftOut = [...(target.leftOut ?? [])].sort()
	return {
		...(landings.length ? { connectionLandings: landings } : {}),
		...(leftOut.length ? { leftOut } : {}),
	}
}
