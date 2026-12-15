import { cloneProcessSection, settleProcessSection } from './process-section'

import { finalizeClonedIdentity } from '@/v2019C1/extensions/lifecycle/cross-cutting/finalize-cloned-identity'
import { applyRecordEdits } from '@/v2019C1/extensions/lifecycle/layers/ied/apply-record-edits'
import { assertIedPlacementOffered } from '@/v2019C1/extensions/lifecycle/layers/ied/assert-ied-placement'
import { followCarriedNames } from '@/v2019C1/extensions/lifecycle/layers/ied/follow-carried-names'
import {
	claimPlacedIedNames,
	resolveIedCollisions,
} from '@/v2019C1/extensions/lifecycle/layers/ied/ied-name-collision'
import {
	planIedOwnership,
	takeIedOwnership,
} from '@/v2019C1/extensions/lifecycle/layers/ied/ied-ownership'
import { cloneCarriedIedPlacement } from '@/v2019C1/extensions/lifecycle/layers/ied/place-carried-ieds'
import {
	assertConnectionLandings,
	readSourceSubNetworks,
} from '@/v2019C1/extensions/lifecycle/layers/ied/place-ied-communication'
import { planPlacementReferences } from '@/v2019C1/extensions/lifecycle/layers/ied/placement-references'
import { readIedCommunications } from '@/v2019C1/extensions/lifecycle/layers/ied/read-ied-communication'
import { settlePlacedIed } from '@/v2019C1/extensions/lifecycle/layers/ied/settle-placed-ied'
import { resolveSsdScope } from '@/v2019C1/extensions/lifecycle/layers/topology'
import { scenarioPolicy } from '@/v2019C1/extensions/lifecycle/scenario-policy'

import type {
	CloneSpecificationParams,
	IedParams,
	IedResult,
	SettleOwnIedParams,
} from './ied.types'
import type { ClonedProcessSection } from './process-section.types'
import type { Config } from '@/v2019C1/config'
import type { PlacedIedClaim } from '@/v2019C1/extensions/lifecycle/layers/ied/ied-name-collision.types'
import type * as Core from '@dialecte/core'

/**
 * Place the IED of a source file (a template ISD, an ICD) in a project as a new IED, or the IED of an instance file (an
 * ISD instance, not named `SPECIFICATION`, or an IID) as a fork, keeping its identity: its uuids as the file gives them,
 * a uuid minted for an element the file gives none. An instance file placed otherwise, an IED `template` or `fork` finds
 * in the project, and a fork whose IED or what it places with it (an ISD's specification, an IID's connections) the
 * project already holds part of by uuid, are refused with `OPTION_NOT_AVAILABLE` before anything is written; the uuid is
 * checked before the name.
 *
 * Clones the IED under the project's root with its type closure (`transplant.deep`: the data types its logical nodes
 * use, reused when the project holds the same, kept apart under another id when one of its ids is taken), then writes
 * the identity the scenario places with: a new IED stamps lineage (each element records its source counterpart as its
 * `templateUuid`, a uuid of its own), its internal uuid references repointed; a fork keeps the file's uuids. Its access
 * points' `ConnectedAP`s land under the project's Communication (the source's copied when it has none): under the `SubNetwork` carrying
 * their subnetwork's uuid as lineage, else of its name, or under that subnetwork added whole; a subnetwork the project
 * holds keeps its own settings, the IED adds its connections only. A name another IED holds is numbered (the consumer's
 * edited name first) by `collisions: 'number'`, the default of a placement stamping the template's identity, or refused
 * with `IED_NAME_TAKEN` before anything is written by `collisions: 'refuse'`, the default of a fork, and the `ConnectedAP`s name the IED as placed, each naming its access
 * point by uuid: one the source names by names only is given the placed access point's uuid. The IED records the
 * source file in its `IEDSourceFiles` (`reference.writeProvenance`, the `fileType` given), retaining what it listed:
 * when the scenario places a new IED, for an ISD instance placed as a fork, and for a device file (an ICD, an IID)
 * whatever the scenario; nothing is recorded at the project's header. An IED placed from a device file stating no
 * original edition takes the edition of its file.
 *
 * The IED of an IID joins the project as a device configured elsewhere: its references to an IED the project does not
 * hold are cut (`planPlacementReferences`: an input without an internal address left out, one with it written without its
 * source, an output's binding cleared and one holding nothing else left out, a receiver or report client left out), those to an IED the project holds kept;
 * a binding carrying a uuid is judged by it. The project takes it as its own: a `fix` or `dataflow` engineering right and
 * an `owner` other than the project's Header id are not written (`planIedOwnership`).
 *
 * The specification an ISD carries beside its IED (a substation section: its levels, the functions and their
 * LNodes) is placed with it as `instantiate.ssd` places a substation scope: each level where the consumer maps it, else
 * on the project's level of its kind when it holds one only, the unit level created under a free name (a `TEMPLATE`
 * bay is named for its kind); what the consumer left out is not placed. The IED and its specification take
 * their identity in one pass, so each LNode names the logical node of the IED placed with it; the commit then writes
 * its names and specifies it on that IED. Another file's substation section (an ICD's) is not placed.
 *
 * @intent place an IED from an ISD, ICD or IID in a project, add an IED from an IID keeping its identity, instantiate a template IED, add an IED from a file as a new IED, place an ISD with its specification (functions and LNodes) in a project, import an ISD instance keeping its identity
 */
export async function ied(tx: Core.Transaction<Config>, params: IedParams): Promise<IedResult> {
	const { sourceQuery, iedRef, fileType } = params
	const scenario = params.scenario ?? 'instantiate'
	// what is not placed yet is refused before anything is written: an ISD instance, an IED the project holds
	await assertIedPlacementOffered(tx, {
		sourceQuery,
		iedRef,
		scenario,
		fileType,
		operation: 'instantiate (ied)',
	})
	return placeIed(tx, { ...params, scenario })
}

/**
 * Place the IED of a source file under the project's root with what travels with it (its type closure, its
 * connections, the specification an ISD carries), with the identity and naming of the scenario's policy, whatever the
 * file type: the placement `ied` makes once it has checked the file type and what the project holds, and the one a
 * larger placement (several IEDs under one policy) repeats per IED. A name the project holds is refused before anything
 * is written when `collisions` asks it.
 */
export async function placeIed(
	tx: Core.Transaction<Config>,
	params: IedParams,
): Promise<IedResult> {
	const { iedRef, anchor } = params
	const scenario = params.scenario ?? 'instantiate'
	const policy = scenarioPolicy({ scenario })
	// the name it is written under, claimed before anything is written: refused when the placement asks
	const claim = await claimPlacedName(tx, { ...params, policy })
	// the source Communication, read once for the landings' check and the placement
	const descriptions = await readIedCommunications(params.sourceQuery, {
		ieds: [{ iedRef, iedName: claim.sourceName }],
	})
	const [description] = descriptions
	const sourceSubNetworks = await readSourceSubNetworks(params.sourceQuery, { descriptions })
	// a landing the placement cannot apply is refused before anything is written
	await assertConnectionLandings(tx, {
		sourceQuery: params.sourceQuery,
		iedRef,
		anchor,
		description,
		sourceSubNetworks,
		matchKey: policy.matchKey,
		connectionLandings: params.connectionLandings,
		leftOut: params.leftOut,
		operation: 'instantiate (ied)',
	})
	// what of its references and ownership the project does not take, read against the project before it is written
	const placing = { ...params, destinationQuery: tx }
	const cut = await planPlacementReferences(placing)
	const ownership = await planIedOwnership(placing)

	// cloned under that name with its connections and type closure, without what the cut leaves out
	const cloned = await cloneCarriedIedPlacement(tx, {
		...params,
		ieds: [
			{
				iedRef,
				sourceName: claim.sourceName,
				name: claim.proposal,
				leaveOut: cut?.leaveOut,
				connectionLandings: params.connectionLandings,
				leftOut: params.leftOut,
			},
		],
		descriptions,
		sourceSubNetworks,
		policy,
	})
	await applyRecordEdits(tx, { edits: cut?.edits ?? [], cloneMappings: cloned.cloneMappings })
	const [own] = cloned.placed
	// the specification the file carries beside its IED, placed with it
	const specification = await cloneSpecification(tx, { ...params, policy })
	const cloneMappings = [...cloned.cloneMappings, ...(specification?.cloneMappings ?? [])]
	// one identity pass over all it placed: an LNode of the specification names the logical node placed with it
	await finalizeClonedIdentity(tx, {
		cloneMappings,
		mode: policy.placementIdentity,
		redirectMappings: [...cloned.redirectMappings, ...(specification?.redirectMappings ?? [])],
	})
	if (specification) {
		await settleProcessSection(tx, {
			...params,
			cloned: specification,
			targetParent: anchor,
			policy,
			cloneMappings,
		})
	}
	await settleOwnIed(tx, { ...params, policy, own, cloneMappings })
	await takeIedOwnership(tx, { placed: own.placed, ownership })
	return { iedRef: own.placed, cloneMappings }
}

/**
 * The IED placed, its identity final (`settlePlacedIed`), then what it holds naming it by its name (an object reference
 * value of its own devices) following the name it took (`followCarriedNames`).
 */
async function settleOwnIed(
	tx: Core.Transaction<Config>,
	params: SettleOwnIedParams,
): Promise<void> {
	const { sourceQuery, own, cloneMappings } = params
	await settlePlacedIed(tx, {
		...params,
		placed: own.placed,
		sourceName: own.sourceName,
		connections: own.connections,
	})
	await followCarriedNames(tx, { sourceQuery, placed: [own], cloneMappings })
}

/**
 * The name the IED is placed under (see `claimPlacedIedNames`): the one the consumer chose, else the source IED's; a
 * name another IED of the project holds numbered, or refused before anything is written when `collisions` asks it, as
 * the type name `TEMPLATE`; a chosen name that is no IED name refused whatever `collisions`.
 */
async function claimPlacedName(
	tx: Core.Transaction<Config>,
	params: CloneSpecificationParams,
): Promise<PlacedIedClaim> {
	const { sourceQuery, iedRef, anchor, overrides, policy } = params
	const [claim] = await claimPlacedIedNames(tx, {
		sourceQuery,
		anchor,
		ieds: [{ iedRef, chosen: overrides?.get(iedRef.id)?.name }],
		collisions: resolveIedCollisions({
			collisions: params.collisions,
			placementIdentity: policy.placementIdentity,
		}),
	})
	return claim
}

/**
 * The clone step of the specification an ISD carries beside its IED (its substation section, see `resolveSsdScope`);
 * `undefined` for another file, an ISD carrying none, or the consumer leaving it all out.
 */
async function cloneSpecification(
	tx: Core.Transaction<Config>,
	params: CloneSpecificationParams,
): Promise<ClonedProcessSection | undefined> {
	const { sourceQuery, anchor, policy } = params
	// an ISD carries the specification of its IED; another file's substation section is no part of the placement
	if (params.fileType !== 'ISD') return undefined
	const scope = await resolveSsdScope(sourceQuery, {})
	if (!scope) return undefined
	return cloneProcessSection(tx, {
		sourceQuery,
		scope,
		targetParent: anchor,
		policy,
		decisionMappings: params.decisionMappings,
		leftOut: params.leftOut,
		operation: 'instantiate (ied)',
	})
}
