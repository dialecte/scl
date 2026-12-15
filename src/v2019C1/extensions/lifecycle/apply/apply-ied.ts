import { throwDialecteError } from '@dialecte/core'

import { SCL_ERRORS } from '@/v2019C1/errors'
import { applyIedCopy } from '@/v2019C1/extensions/lifecycle/copy'
import {
	annotateInstance,
	sourceToTargetMap,
} from '@/v2019C1/extensions/lifecycle/engine/correlate'
import {
	acceptedRefIds,
	collisionOverrides,
	firstTimeGroups,
	leftOutRefIds,
} from '@/v2019C1/extensions/lifecycle/engine/decide'
import { ied as instantiateIed } from '@/v2019C1/extensions/lifecycle/instantiate/transaction'
import { PLACED_IED_FILE_TYPES } from '@/v2019C1/extensions/lifecycle/instantiate/transaction/ied.constants'
import { resolveIedScenario } from '@/v2019C1/extensions/lifecycle/layers/ied/resolve-ied-instance'
import { scenarioPolicy } from '@/v2019C1/extensions/lifecycle/scenario-policy'
import { reconcileIed } from '@/v2019C1/extensions/lifecycle/update/transaction/ied'

import type { ApplyIedParams, AppliedIed } from './apply-ied.types'
import type { AppliedInstance } from './apply.types'
import type { Config } from '@/v2019C1/config'
import type { PlacedIedFileType } from '@/v2019C1/extensions/lifecycle/instantiate/transaction'
import type { SclFileType } from '@/v2019C1/extensions/reference/transaction'
import type * as Core from '@dialecte/core'

/**
 * Write the first placement of an IED a report lists (`instantiate.ied`): a template ISD's or an ICD's IED as a new
 * one, an ISD instance's or an IID's as a fork keeping its identity (an IID's references to IEDs the project does not
 * hold cut, as the report lists), an ISD's with the specification it carries beside it, where the
 * consumer mapped its levels and without what the consumer left out, unless the IED's group is skipped; then each report
 * node annotated with what it became. What the report does not offer is refused before anything is written, with
 * `OPTION_NOT_AVAILABLE` (checked again by `instantiate.ied`; a report of an ICD's new IED made with no scenario,
 * applied once more, is refused `REPORT_STALE` before; one made with an explicit `instantiate` places another IED): an IED read from an
 * SCD, an instance file placed other than as a fork, an IED the project already holds, a fork whose IED or what it
 * places with it the project holds an element of by its uuid.
 */
export async function applyIed(
	tx: Core.Transaction<Config>,
	params: ApplyIedParams,
): Promise<AppliedIed> {
	const { target, report, decisions } = params
	// a copy is its own pass: no file it is placed from, no instance of a template to update
	if (target.scenario === 'copy') return applyIedCopy(tx, params)
	const { sourceQuery, ref: iedRef } = target
	const fileType = report.target?.fileType
	// an IED the project holds from this template is updated, never placed a second time
	const updated = await applyIedUpdate(tx, params)
	if (updated) return { ieds: updated }
	const placedType = placedFileType(fileType)

	// the first placement is one group: skipped, nothing is written
	const groups = firstTimeGroups(report, {})
	const gate = acceptedRefIds({ groups, decisions })
	if (!gate.sourceIds.has(iedRef.id)) return { ieds: [] }

	const placed = await instantiateIed(tx, {
		sourceQuery,
		iedRef,
		anchor: target.anchor,
		fileType: placedType,
		// the report target's operation: a placement it made is not placed a second time
		scenario: target.scenario,
		overrides: collisionOverrides({ groups, decisions }),
		keepNameTypesFrom: target.resolution?.keepNameTypesFrom,
		placeholderLineages: params.placeholderLineages,
		decisionMappings: target.resolution?.mappings,
		connectionLandings: target.connectionLandings,
		// what the consumer left out of the specification is not placed, nor the connections left out
		leftOut: new Set([
			...leftOutRefIds({ groups, decisions }).sourceIds,
			...(target.leftOut ?? []),
		]),
		collisions: target.collisions,
	})
	// the IED and its specification are placed in one pass: every instance of the report is annotated from it
	const added = sourceToTargetMap(placed.cloneMappings)
	for (const reportInstance of report.instances) {
		if (!reportInstance.rootRef) annotateInstance({ reportInstance, added })
	}
	return { ieds: [{ ref: placed.iedRef, placement: 'placed' }] }
}

/**
 * The update the report lists of the IED of the project placed from the template (`reconcileIed`); undefined when the
 * project holds none (a first placement). A report made for a first placement, or for another instance, is refused
 * with `REPORT_TARGET_MISMATCH` (`meta: { field: 'targetInstance' }`).
 */
async function applyIedUpdate(
	tx: Core.Transaction<Config>,
	params: ApplyIedParams,
): Promise<AppliedInstance<'IED'>[] | undefined> {
	const { target, report, decisions } = params
	const fileType = report.target?.fileType
	// the decision `query.lifecycle.scenarioOf` reads too: the IED updated, or a placement offered
	const { instance, correlation, updatesProjectIed } = await resolveIedScenario(tx, {
		sourceQuery: target.sourceQuery,
		iedRef: target.ref,
		scenario: target.scenario,
		fileType,
		targetInstance: target.targetInstance,
		operation: 'apply (ied)',
	})
	if (!instance || !fileType) return undefined
	const [reported] = report.instances
	if (reported?.rootRef?.id !== instance.id) {
		throwDialecteError(SCL_ERRORS.REPORT_TARGET_MISMATCH, {
			meta: { field: 'targetInstance' },
			detail: 'apply (ied): the report was not made for the update of the IED the project holds',
		})
	}
	return reconcileIed(tx, {
		policy: scenarioPolicy({ scenario: target.scenario }),
		scenario: target.scenario === 'fork' ? 'fork' : 'template',
		sourceQuery: target.sourceQuery,
		iedRef: target.ref,
		anchor: target.anchor,
		instance,
		correlation,
		updatesProjectIed: updatesProjectIed === true,
		fileType,
		report,
		decisions,
		removalBase: params.removalBase,
		placeholderLineages: params.placeholderLineages,
		connectionLandings: target.connectionLandings,
		leftOut: target.leftOut,
		keepNameTypesFrom: target.resolution?.keepNameTypesFrom,
		takeOver: target.resolution?.takeOver,
		notPermitted: target.resolution?.notPermitted,
		keep: target.resolution?.keep,
		supervision: target.resolution?.supervision,
		decisionMappings: target.resolution?.mappings,
	})
}

/** The type of file an IED is placed from: the report refused another. */
function placedFileType(fileType: SclFileType | undefined): PlacedIedFileType {
	const placed = PLACED_IED_FILE_TYPES.find((type) => type === fileType)
	if (placed) return placed
	return throwDialecteError('ASSERTION_FAILED', {
		detail: `apply (ied): an IED is placed from an ISD, an ICD or an IID, not from ${String(fileType)}`,
	})
}
