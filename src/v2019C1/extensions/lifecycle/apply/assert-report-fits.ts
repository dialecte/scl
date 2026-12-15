import { throwDialecteError } from '@dialecte/core'

import { SCL_ERRORS } from '@/v2019C1/errors'
import {
	iedsPlacedFrom,
	reportedElement,
} from '@/v2019C1/extensions/lifecycle/report/report-target'
import { REPORT_TARGET_FIELDS } from '@/v2019C1/extensions/lifecycle/report/report-target.constants'
import { sortInDocumentOrder } from '@/v2019C1/helpers/document-order'

import type {
	AssertReportBaseParams,
	AssertReportCollisionsParams,
	AssertReportLandingsParams,
} from './assert-report-fits.types'
import type { Config } from '@/v2019C1/config'
import type {
	LifecycleScenario,
	LifecycleTarget,
} from '@/v2019C1/extensions/lifecycle/contract.types'
import type {
	DiffReport,
	ReportedElement,
	ReportTarget,
	ReportTargetField,
} from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { DecisionMappings } from '@/v2019C1/extensions/lifecycle/mapping/mapping.types'
import type * as Core from '@dialecte/core'
import type { AnyRefOrRecord, AnyTrackedRecord } from '@dialecte/core'

/**
 * Refuse, before anything is written, a report applied to another target than the one it was made for (or carrying
 * none: `REPORT_TARGET_MISMATCH`), then a report naming an element the document no longer holds — an instance it
 * covers, an element one of its mappings or one of the consumer's choices lands on, an IED of the source's lineage
 * come into the project since a report of a new IED was made (`REPORT_STALE`).
 */
export async function assertReportFits(
	tx: Core.Transaction<Config>,
	params: {
		report: DiffReport
		target: LifecycleTarget
		/** The target asked, as `reportTargetOf` reads it. */
		asked: ReportTarget
		decisionMappings?: DecisionMappings
	},
): Promise<void> {
	const { report, target, asked, decisionMappings } = params
	const made = report.target
	if (!made) refuseTarget({ field: 'report' })
	const field = REPORT_TARGET_FIELDS.find((name) => !sameTargetField({ made, asked, name }))
	if (field) refuseTarget({ field })
	if (made.placedFrom)
		await assertNonePlacedSince(tx, {
			target,
			placedFrom: made.placedFrom,
			placedNow: asked.placedFrom,
		})

	for (const instance of report.templateInstances) {
		await assertStillHeld(tx, { element: instance, kind: 'instance' })
	}
	const reportMappings = [
		...report.mappings,
		...report.instances.flatMap((instance) => instance.mappings),
	]
	for (const { mapping } of reportMappings) {
		if (mapping && 'existing' in mapping) {
			await assertStillHeld(tx, { element: mapping.existing, kind: 'mapping' })
		}
	}
	for (const choice of decisionMappings?.values() ?? []) {
		if ('existing' in choice)
			await assertStillHeld(tx, { element: choice.existing, kind: 'mapping' })
	}
}

/**
 * Refuse, before anything is written, a first placement asked with other collisions than the report given was made
 * with (`REPORT_TARGET_MISMATCH`, `meta: { field: 'collisions' }`): the decisions name the IED as that report asked.
 */
export function assertReportCollisions(params: AssertReportCollisionsParams): void {
	const made = params.report?.target?.collisions
	if (made && made !== params.collisions) refuseTarget({ field: 'collisions' })
}

/**
 * Refuse, before anything is written, a first placement asked with other connection landings or left-out than the
 * report given was made with (`REPORT_TARGET_MISMATCH`, `meta: { field: 'connectionLandings' | 'leftOut' }`).
 */
export function assertReportLandings(params: AssertReportLandingsParams): void {
	const { report, asked } = params
	const made = report?.target
	if (!made) return
	if (JSON.stringify(made.connectionLandings) !== JSON.stringify(asked.connectionLandings)) {
		refuseTarget({ field: 'connectionLandings' })
	}
	if (JSON.stringify(made.leftOut) !== JSON.stringify(asked.leftOut))
		refuseTarget({ field: 'leftOut' })
}

/**
 * Refuse, before anything is written, a report applied with another base than the one it was made with
 * (`REPORT_TARGET_MISMATCH`, `meta: { field: 'base' }`): the base document, or none on one side only. For the update that
 * does not go through `assertReportFits`.
 */
export async function assertReportBase(params: AssertReportBaseParams): Promise<void> {
	const made = params.report?.target
	if (!made) return
	const base = params.baseQuery ? (await params.baseQuery.getDocumentInfo()).id : undefined
	if (made.base !== base) refuseTarget({ field: 'base' })
}

/**
 * Refuse, before anything is written, a report made for another operation than the update applying it
 * (`REPORT_TARGET_MISMATCH`, `meta: { field: 'scenario' }`): an ICD reported with no scenario runs `instantiate`, a new
 * IED beside those the project holds, which `update.ied` (`template`) does not. For the update that does not go through
 * `assertReportFits`.
 */
export function assertReportScenario(params: {
	report: DiffReport | undefined
	scenario: LifecycleScenario
}): void {
	const made = params.report?.target
	if (made && made.scenario !== params.scenario) refuseTarget({ field: 'scenario' })
}

/** Whether a field of the target a report was made for is the one asked for: elements by tag and record id. */
function sameTargetField(params: {
	made: ReportTarget
	asked: ReportTarget
	name: (typeof REPORT_TARGET_FIELDS)[number]
}): boolean {
	const { made, asked, name } = params
	const madeValue = made[name]
	const askedValue = asked[name]
	// the landings and the left-out are recorded sorted: the same ones compare equal
	if (Array.isArray(madeValue) || Array.isArray(askedValue)) {
		return JSON.stringify(madeValue) === JSON.stringify(askedValue)
	}
	if (typeof madeValue === 'object' && typeof askedValue === 'object') {
		return madeValue.tagName === askedValue.tagName && madeValue.id === askedValue.id
	}
	return madeValue === askedValue
}

function refuseTarget(params: { field: ReportTargetField }): never {
	const { field } = params
	return throwDialecteError(SCL_ERRORS.REPORT_TARGET_MISMATCH, {
		meta: { field },
		detail:
			field === 'report'
				? 'the report carries no target: it was not made by query.lifecycle.report'
				: `the report was made for another ${field} than the one it is applied to`,
	})
}

/**
 * Refuse a report of a new IED applied after another IED of the same source's lineage came into the project (`REPORT_STALE`,
 * `kind: 'placed'`, the first such IED in document order): the report applied twice, another report of it applied first,
 * or a copy of an IED placed from it.
 */
async function assertNonePlacedSince(
	tx: Core.Transaction<Config>,
	params: {
		target: LifecycleTarget
		placedFrom: readonly string[]
		/** The IEDs placed from the source now, as the target asked read them: read here only when it did not. */
		placedNow: readonly string[] | undefined
	},
): Promise<void> {
	const placedNow =
		params.placedNow ?? (await iedsPlacedFrom(tx, params.target)).map((ied) => ied.id)
	const sinceIds = placedNow.filter((id) => !params.placedFrom.includes(id))
	if (sinceIds.length === 0) return
	const since: AnyTrackedRecord[] = []
	for (const id of sinceIds) {
		// dialecte-allow query-in-loop: only on a refusal, the IEDs placed since the report, a handful
		const record = await tx.any.getRecord({ tagName: 'IED', id })
		if (record) since.push(record)
	}
	const [first] = await sortInDocumentOrder(tx, { records: since })
	const element: ReportedElement = reportedElement(first ?? since[0])
	throwDialecteError(SCL_ERRORS.REPORT_STALE, {
		meta: { kind: 'placed', element },
		detail: `the report places a new IED from its source, and <IED> "${element.id}" of its lineage came into the project since the report was made (placed from it, or a copy of one)`,
	})
}

/** Refuse a report naming an element the document no longer holds. */
async function assertStillHeld(
	tx: Core.Transaction<Config>,
	params: { element: AnyRefOrRecord; kind: 'instance' | 'mapping' },
): Promise<void> {
	const { kind } = params
	if (await tx.any.getRecord(params.element)) return
	const element: ReportedElement = reportedElement(params.element)
	throwDialecteError(SCL_ERRORS.REPORT_STALE, {
		meta: { element, kind },
		detail: `the report names <${element.tagName}> "${element.id}" (${kind}), which the document no longer holds`,
	})
}
