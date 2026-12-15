import { IED_SOURCE_EXTENSIONS, SSD_SOURCE_EXTENSIONS } from './report-target.constants'

import { resolveIedCollisions } from '@/v2019C1/extensions/lifecycle/layers/ied/ied-name-collision'
import { scenarioPolicy } from '@/v2019C1/extensions/lifecycle/scenario-policy'
import { readSourceFileType } from '@/v2019C1/extensions/lifecycle/source-file-type'

import type { Config } from '@/v2019C1/config'
import type { LifecycleTarget } from '@/v2019C1/extensions/lifecycle/contract.types'
import type {
	ReportedElement,
	ReportedLanding,
	ReportTarget,
} from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { ConnectionLandings } from '@/v2019C1/extensions/lifecycle/layers/ied/connection-landings.types'
import type { SclFileType } from '@/v2019C1/extensions/reference/transaction'
import type * as Core from '@dialecte/core'
import type { AnyRefOrRecord } from '@dialecte/core'

/**
 * The target a report is made for, read from the target it is asked for and the documents: what `apply` compares the
 * report with. The operation is `template` when none is asked for. For an IED or a substation template, the type of file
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
	const scenario = target.scenario ?? 'template'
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
		...reportedLandings(target.verb === 'ied' ? target : {}),
	}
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
