import { cloneProcessSection, settleProcessSection } from './process-section'
import { DEFAULT_SSD_FILE_TYPE } from './ssd.constants'

import { throwDialecteError } from '@dialecte/core'
import { toRef } from '@dialecte/core/helpers'

import { SCL_ERRORS } from '@/v2019C1/errors'
import { finalizeClonedIdentity } from '@/v2019C1/extensions/lifecycle/cross-cutting/finalize-cloned-identity'
import { readScopeBoundIeds } from '@/v2019C1/extensions/lifecycle/layers/ied/carried-ied-placement'
import {
	claimPlacedIedNames,
	resolveIedCollisions,
} from '@/v2019C1/extensions/lifecycle/layers/ied/ied-name-collision'
import {
	cloneCarriedIedPlacement,
	settleCarriedIeds,
} from '@/v2019C1/extensions/lifecycle/layers/ied/place-carried-ieds'
import { readSourceSubNetworks } from '@/v2019C1/extensions/lifecycle/layers/ied/place-ied-communication'
import { readIedCommunications } from '@/v2019C1/extensions/lifecycle/layers/ied/read-ied-communication'
import { resolveSsdScope } from '@/v2019C1/extensions/lifecycle/layers/topology'
import { scenarioPolicy } from '@/v2019C1/extensions/lifecycle/scenario-policy'
import { writeProvenance } from '@/v2019C1/extensions/reference/transaction'

import type { ReadPlacedIedsParams, SsdParams, SsdResult } from './ssd.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { CarriedIed } from '@/v2019C1/extensions/lifecycle/layers/ied/place-carried-ieds.types'
import type * as Core from '@dialecte/core'

/**
 * Instantiate the process-section content carried by an SSD into a target project.
 *
 * The topology layer OWNS its frame: `cloneTopologyContent` REPRODUCES the source structural
 * skeleton (Substation/VoltageLevel/Bay + BayType + equipment) by name under `targetParent`, then
 * consumes the application/function layers to place the Applications + their composed Functions +
 * standalone Functions (with the type closure) under the name-correct level. Cross-cutting satellites
 * travel too; then the identity the scenario places with applies (a new instance, for bay-typical reuse = fresh
 * uuid + templateUuid; a fork, for a project base = preserved uuids). The placement is recorded once as a
 * document-level `SclFileReference` under the target `Header > SourceFiles`, in every scenario.
 *
 * The IEDs the scope carries (`ieds`; absent: those its own LNodes are bound to or specified on; a fork places none) are
 * placed with it under the same identity, in one identity pass (see `cloneCarriedIedPlacement`), each written under
 * the name it claims beside the project's IEDs and the others (`claimPlacedIedNames`), what the placement cloned naming
 * one by name following that name (`settleCarriedIeds`). An IED accepted while the scope is left out is placed alone.
 *
 * The scope is the element the consumer names; the `TEMPLATE` scaffolding, named or read from the file when
 * nothing is, is walked down `Substation -> VoltageLevel -> Bay` to the unit it holds (see `resolveSsdScope`).
 *
 * @intent instantiate an SSD into a project, add a bay typical or process section from a template, use an SSD as a project base
 */
export async function ssd(tx: Core.Transaction<Config>, params: SsdParams): Promise<SsdResult> {
	const { sourceQuery, scopeRef } = params
	const policy = scenarioPolicy({ scenario: params.scenario ?? 'instantiate' })

	const scope = await resolveSsdScope(sourceQuery, { ref: scopeRef })
	if (!scope) {
		throwDialecteError(SCL_ERRORS.TEMPLATE_ROOT_NOT_FOUND, {
			detail: 'instantiate.ssd: no instantiable root found in the SSD',
		})
	}
	const root = await tx.getRoot()
	const projectRoot = toRef(root) as Scl.Ref<'SCL'>
	// the IEDs the scope carries, the name each is written under claimed before anything is written
	const ieds = await readPlacedIeds(tx, { ...params, policy, scope, projectRoot })
	const cloned = await cloneProcessSection(tx, {
		...params,
		scope,
		policy,
		operation: 'instantiate.ssd',
	})
	// the consumer left everything out: nothing is written, not even where it came from
	if (!cloned && ieds.length === 0) return { scopeRef: scope.root, cloneMappings: [], ieds: [] }
	// the source Communication, read once for every IED placed
	const descriptions =
		ieds.length === 0
			? []
			: await readIedCommunications(sourceQuery, {
					ieds: ieds.map(({ iedRef, sourceName }) => ({ iedRef, iedName: sourceName })),
				})
	const sourceSubNetworks = await readSourceSubNetworks(sourceQuery, { descriptions })
	const carried = await cloneCarriedIedPlacement(tx, {
		...params,
		ieds,
		descriptions,
		sourceSubNetworks,
		anchor: projectRoot,
		policy,
	})
	const cloneMappings = [...(cloned?.cloneMappings ?? []), ...carried.cloneMappings]

	// one identity pass over all it placed: an LNode bound to a carried IED names its copy
	await finalizeClonedIdentity(tx, {
		cloneMappings,
		mode: policy.placementIdentity,
		redirectMappings: [...(cloned?.redirectMappings ?? []), ...carried.redirectMappings],
	})
	if (cloned) {
		await settleProcessSection(tx, {
			...params,
			cloned,
			policy,
			cloneMappings: cloned.cloneMappings,
		})
	}
	const fileType = params.fileType ?? DEFAULT_SSD_FILE_TYPE
	await settleCarriedIeds(tx, {
		...params,
		fileType,
		policy,
		placed: carried.placed,
		cloneMappings,
	})
	await writeProvenance(tx, { sourceQuery, target: { anchor: 'document', fileType } })

	return {
		scopeRef: scope.root,
		cloneMappings,
		ieds: carried.placed.map((ied) => ied.placed),
	}
}

/**
 * The IEDs of the template placed with the scope, each with the name it is written under: those the consumer names,
 * else every IED the scope's own LNodes (those it does not leave out) are bound to or specified on; none in a fork,
 * which keeps the file's identity. The names are claimed before anything is written (`claimPlacedIedNames`): the
 * consumer's chosen name first, numbered or refused when taken as `collisions` says.
 */
async function readPlacedIeds(
	tx: Core.Transaction<Config>,
	params: ReadPlacedIedsParams,
): Promise<CarriedIed[]> {
	const { sourceQuery, policy, scope, overrides } = params
	if (policy.placementIdentity === 'keep') return []
	const leftOut = new Set([...(params.leftOut ?? []), ...scope.leftOut])
	const bound = params.ieds
		? []
		: await readScopeBoundIeds(sourceQuery, { scopeRef: scope.root, leftOut })
	const iedRefs = params.ieds ?? bound.map(({ ied }) => ied)
	const claims = await claimPlacedIedNames(tx, {
		sourceQuery,
		anchor: params.projectRoot,
		ieds: iedRefs.map((ied) => ({ iedRef: ied, chosen: overrides?.get(ied.id)?.name })),
		collisions: resolveIedCollisions({
			collisions: params.collisions,
			placementIdentity: policy.placementIdentity,
		}),
	})
	return iedRefs.map((iedRef, at) => ({
		iedRef,
		sourceName: claims[at].sourceName,
		name: claims[at].proposal,
	}))
}
