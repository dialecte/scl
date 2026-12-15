import { IED_COPY_DESCRIPTION_WARNING_CODES } from './copy.constants'
import { describeIedCopy } from './describe-ied-copy'
import { followCopiedObjectReferences } from './follow-copied-object-references'
import { readCopySource } from './read-copy-source'
import { writeCopyRegistrations } from './write-copy-registrations'

import { finalizeClonedIdentity } from '@/v2019C1/extensions/lifecycle/cross-cutting/finalize-cloned-identity'
import {
	annotateInstance,
	sourceToTargetMap,
} from '@/v2019C1/extensions/lifecycle/engine/correlate'
import {
	acceptedRefIds,
	collisionOverrides,
	firstTimeGroups,
} from '@/v2019C1/extensions/lifecycle/engine/decide'
import { readDiffPolicy } from '@/v2019C1/extensions/lifecycle/engine/diff-policy'
import { applyRecordEdits } from '@/v2019C1/extensions/lifecycle/layers/ied/apply-record-edits'
import { bindConnections } from '@/v2019C1/extensions/lifecycle/layers/ied/bind-connections'
import { followCarriedNames } from '@/v2019C1/extensions/lifecycle/layers/ied/follow-carried-names'
import {
	claimPlacedIedNames,
	resolveIedCollisions,
} from '@/v2019C1/extensions/lifecycle/layers/ied/ied-name-collision'
import { takeIedOwnership } from '@/v2019C1/extensions/lifecycle/layers/ied/ied-ownership'
import { placeIedCommunication } from '@/v2019C1/extensions/lifecycle/layers/ied/place-ied-communication'
import { scenarioPolicy } from '@/v2019C1/extensions/lifecycle/scenario-policy'
import { deep } from '@/v2019C1/extensions/lifecycle/transplant/transaction'

import type { ApplyIedCopyParams } from './apply-ied-copy.types'
import type { IedCopyDescription } from './describe-ied-copy.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { AppliedIed } from '@/v2019C1/extensions/lifecycle/apply/apply-ied.types'
import type { ReportWarning } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { PlacedCarriedIed } from '@/v2019C1/extensions/lifecycle/layers/ied/follow-carried-names.types'
import type * as Core from '@dialecte/core'

/**
 * Write the copy of an IED the report lists, in one pass: the IED whole under the name it takes (refused when the copy
 * asks it and the name is taken), its connections beside the original's, then the references it keeps and the identifiers it
 * renews as the description says, each element a uuid of its own, what names the IED by its name following its new name,
 * the ownership the project takes, and — the inputs kept — the registrations on the publishers' control blocks. The
 * report's nodes are annotated with what they became. Returns the IED placed and the warnings of the copy as decided (the
 * effective report's). Nothing is written, nor warned, when the consumer skips the IED's group.
 */
export async function applyIedCopy(
	tx: Core.Transaction<Config>,
	params: ApplyIedCopyParams,
): Promise<AppliedIed> {
	const { target, report, decisions } = params
	const { sourceQuery } = target
	const iedRef = target.ref as Scl.Ref<'IED'>
	const { anchor } = target
	const groups = firstTimeGroups(report, {})
	if (!acceptedRefIds({ groups, decisions }).sourceIds.has(iedRef.id ?? ''))
		return { ieds: [], warnings: [] }
	const policy = scenarioPolicy({ scenario: 'copy' })
	const copySource =
		(await readCopySource({ query: tx, sourceQuery, scenario: 'copy' })) ?? 'same-document'
	const [claim] = await claimPlacedIedNames(tx, {
		sourceQuery,
		anchor,
		ieds: [
			{ iedRef, chosen: collisionOverrides({ groups, decisions }).get(iedRef.id ?? '')?.name },
		],
		collisions: resolveIedCollisions({
			collisions: target.collisions,
			placementIdentity: policy.placementIdentity,
		}),
	})
	const description = await describeIedCopy(tx, {
		sourceQuery,
		copySource,
		ref: iedRef,
		anchor,
		decisions,
		claim,
		diffPolicy: readDiffPolicy({ resolution: target.resolution, copySource }),
		placeholderLineages: params.placeholderLineages,
	})
	const cloned = await deep(tx, {
		sourceQuery,
		ref: iedRef,
		targetParent: anchor,
		withTypes:
			copySource === 'same-document'
				? false
				: { keepNameFrom: target.resolution?.keepNameTypesFrom },
		attributes: writtenAttributes({
			iedId: iedRef.id,
			name: claim.proposal,
			renewals: description.renewals,
		}),
		leaveOut: description.plan.leaveOut,
	})
	const communication = await placeIedCommunication(tx, {
		sourceQuery,
		iedRef,
		anchor,
		matchKey: policy.matchKey,
		placeholderLineages: params.placeholderLineages,
		iedName: claim.proposal,
		description: description.communication.description,
		sourceSubNetworks: description.communication.sourceSubNetworks,
		copySource,
	})
	const placed = { tagName: 'IED', id: cloned.record.id } as const
	const cloneMappings = [...cloned.cloneMappings, ...communication.cloneMappings]
	await applyRecordEdits(tx, { edits: description.edits, cloneMappings: cloned.cloneMappings })
	await finalizeClonedIdentity(tx, {
		cloneMappings,
		mode: policy.placementIdentity,
		redirectMappings: communication.redirectMappings,
	})
	await bindConnections(tx, { ied: placed, cloneMappings: communication.cloneMappings })
	const copy: PlacedCarriedIed = {
		source: iedRef,
		placed,
		sourceName: claim.sourceName,
		name: claim.proposal,
		cloneMappings: cloned.cloneMappings,
		connections: communication.cloneMappings,
	}
	await followCarriedNames(tx, { sourceQuery, placed: [copy], cloneMappings })
	await followCopiedObjectReferences(tx, { renewals: description.renewals, placed: copy })
	await takeIedOwnership(tx, { placed, ownership: description.ownership })
	await writeCopyRegistrations(tx, {
		copy,
		registrations: description.registrations,
		decisions,
		cloneMappings: cloned.cloneMappings,
	})
	const added = sourceToTargetMap(cloneMappings)
	for (const reportInstance of report.instances) {
		if (!reportInstance.rootRef) annotateInstance({ reportInstance, added })
	}
	return {
		ieds: [{ ref: placed, placement: 'placed' }],
		warnings: effectiveCopyWarnings({
			given: report.warnings ?? [],
			decided: description.warnings,
		}),
	}
}

/**
 * The warnings of a copy as decided: the given report's own (its nodes', not the copy's description) kept, the
 * description's replaced with those of the decided one.
 */
function effectiveCopyWarnings(params: {
	given: readonly ReportWarning[]
	decided: readonly ReportWarning[]
}): ReportWarning[] {
	const { given, decided } = params
	return [
		...decided,
		...given.filter(function isReportOwn({ code }) {
			return !IED_COPY_DESCRIPTION_WARNING_CODES.includes(code)
		}),
	]
}

/**
 * The attributes the clone is written with over the source's: the IED's name, and the identifiers it renews. Written at the
 * clone's creation, not updated after: no rename is seen, so nothing of the project naming the source's value follows it.
 */
function writtenAttributes(params: {
	iedId: string
	name: string
	renewals: IedCopyDescription['renewals']
}): Map<string, Record<string, string>> {
	const { iedId, name, renewals } = params
	const written = new Map<string, Record<string, string>>([[iedId, { name }]])
	for (const { id, attribute, renewed } of renewals) {
		written.set(id, { ...written.get(id), [attribute]: renewed })
	}
	return written
}
