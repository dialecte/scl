import {
	DEFAULT_IED_COLLISIONS,
	FIRST_NUMBER_SUFFIX,
	IED_NAME_TYPE,
} from './ied-name-collision.constants'

import { throwDialecteError } from '@dialecte/core'
import { validateValue } from '@dialecte/core/utils'

import { NAME_ATTRIBUTE } from '@/v2019C1/constants/attribute-names.constants'
import { IED_TAG } from '@/v2019C1/constants/element-tags.constants'
import { TEMPLATE_NAME } from '@/v2019C1/constants/naming'
import { SCL_ERRORS } from '@/v2019C1/errors'
import {
	findViolationInScope,
	readConstraintScope,
} from '@/v2019C1/extensions/lifecycle/constraints/find-constraint-violation'
import { findUniqueValueInScope } from '@/v2019C1/extensions/lifecycle/constraints/resolve-unique-value'
import { readAttribute } from '@/v2019C1/helpers'

import type {
	ClaimPlacedIedNamesParams,
	AskedName,
	AskedNameParams,
	ClaimInScopeParams,
	HeldUnderParams,
	IedNameClaimsParams,
	PlacedIedClaim,
	RefuseInvalidNameParams,
	RefuseNameChosenTwiceParams,
	WithNameClaimParams,
	IedNameClaim,
	IedNameClaimParams,
	ReadIedNameParams,
	RefuseIedNameParams,
	ResolveIedCollisionsParams,
} from './ied-name-collision.types'
import type { Config } from '@/v2019C1/config'
import type { IedCollisions } from '@/v2019C1/extensions/lifecycle/contract.types'
import type { ReportInstance } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type * as Core from '@dialecte/core'

/** What a first placement does with a taken name: the consumer's choice, else the default of the identity it places with. */
export function resolveIedCollisions(params: ResolveIedCollisionsParams): IedCollisions {
	return params.collisions ?? DEFAULT_IED_COLLISIONS[params.placementIdentity]
}

/**
 * Whether another IED under the project root holds a name, and the name numbering would write instead (the one rule
 * a numbered placement follows): one read of the root's IEDs.
 */
export async function readIedNameClaim(
	query: Core.Query<Config>,
	params: IedNameClaimParams,
): Promise<IedNameClaim> {
	const { anchor } = params
	const scope = await readConstraintScope(query, { parentRef: anchor, childTag: IED_TAG })
	return claimInScope({ ...params, scope })
}

/**
 * The names several IEDs placed together claim, in the order given: each against the project's IEDs and the other IEDs
 * of the placement, an earlier one under the name it claimed, a later one under its own (the consumer's chosen name,
 * else the source IED's). This is the state a numbered placement names each in, so the names proposed are the names
 * written. One read of the project's IEDs, one of the source IEDs.
 */
export async function readIedNameClaims(
	query: Core.Query<Config>,
	params: IedNameClaimsParams,
): Promise<PlacedIedClaim[]> {
	const { sourceQuery, anchor, ieds } = params
	if (ieds.length === 0) return []
	const scope = await readConstraintScope(query, { parentRef: anchor, childTag: IED_TAG })
	const read = await sourceQuery.getRecords(ieds.map((ied) => ied.iedRef))
	const records = read.map(
		(record, at) =>
			record ??
			throwDialecteError('ELEMENT_NOT_FOUND', {
				detail: `the source holds no IED "${ieds[at].iedRef.id}"`,
				ref: ieds[at].iedRef,
			}),
	)
	const sourceNames = records.map(
		(record) => readAttribute({ record, name: NAME_ATTRIBUTE, defaults: 'none' }) ?? '',
	)
	const names = ieds.map((ied, at) => ied.chosen ?? sourceNames[at])
	const claims: PlacedIedClaim[] = []
	let held = records.map((record, at) => heldUnder({ record, name: names[at] }))
	for (const [at, name] of names.entries()) {
		const others = held.filter((_record, other) => other !== at)
		const claim = claimInScope({
			scope: { ...scope, children: [...scope.children, ...others] },
			anchor,
			name,
		})
		claims.push({ ...claim, name, sourceName: sourceNames[at] })
		held = held.with(at, heldUnder({ record: records[at], name: claim.proposal }))
	}
	return claims
}

/** A source IED as it sits beside the project's while the placement names it: under the name it holds for now. */
function heldUnder(params: HeldUnderParams): Core.AnyTreeRecord {
	const { record, name } = params
	const attributes = record.attributes.map((attribute) =>
		attribute.name === NAME_ATTRIBUTE ? { ...attribute, value: name } : attribute,
	)
	return { ...record, attributes, tree: [] } as Core.AnyTreeRecord
}

/** {@link readIedNameClaim} on a scope already read. Pure. */
function claimInScope(params: ClaimInScopeParams): IedNameClaim {
	const { scope, anchor, name, excludeId } = params
	const candidate = { [NAME_ATTRIBUTE]: name }
	const violation = findViolationInScope({ scope, candidate, excludeId })
	if (!violation) return { taken: false, proposal: name }
	const proposal = findUniqueValueInScope({
		scope,
		parentRef: anchor,
		childTag: IED_TAG,
		candidate,
		attr: NAME_ATTRIBUTE,
		excludeId,
	})
	return { taken: true, proposal }
}

/**
 * The names several IEDs placed together are written under, claimed as {@link readIedNameClaims} claims them (each
 * against the project and the others of the placement): a taken name numbered (`collisions: 'number'`), or refused
 * before anything is written (`'refuse'`: `IED_NAME_TAKEN`, the type name `TEMPLATE` with `IED_NAME_INVALID`); a name
 * the consumer chose that is no IED name refused whatever `collisions` (`IED_NAME_INVALID`). The name each takes is its
 * claim's `proposal`: written with its copy, it is never renamed after.
 */
export async function claimPlacedIedNames(
	query: Core.Query<Config>,
	params: ClaimPlacedIedNamesParams,
): Promise<PlacedIedClaim[]> {
	const { ieds, collisions } = params
	for (const { chosen } of ieds) {
		if (chosen) refuseInvalidName({ name: chosen })
	}
	refuseNameChosenTwice({ ieds })
	const claims = await readIedNameClaims(query, params)
	if (collisions !== 'refuse') return claims
	for (const { name, taken } of claims) {
		if (taken) {
			throwDialecteError(SCL_ERRORS.IED_NAME_TAKEN, {
				meta: { name },
				detail: `the IED name "${name}" is held by another IED of the project or of the placement`,
			})
		}
		if (name === TEMPLATE_NAME) refuseIedName({ name, issue: 'template' })
	}
	return claims
}

/**
 * Refuse a name the consumer chose for two IEDs of one placement (`IED_NAME_TAKEN`), whatever `collisions`: the two
 * choices contradict each other. A chosen name another IED holds is numbered or refused as `collisions` says.
 */
function refuseNameChosenTwice(params: RefuseNameChosenTwiceParams): void {
	const chosen = params.ieds.flatMap(({ chosen }) => (chosen ? [chosen] : []))
	const twice = chosen.find((name, at) => chosen.indexOf(name) !== at)
	if (twice === undefined) return
	throwDialecteError(SCL_ERRORS.IED_NAME_TAKEN, {
		meta: { name: twice },
		detail: `the IED name "${twice}" is chosen for two IEDs of the placement`,
	})
}

/** Refuse a name the consumer chose that the IED name type refuses (`IED_NAME_INVALID`, the step that refused it). */
function refuseInvalidName(params: RefuseInvalidNameParams): void {
	const { name } = params
	const issue = validateValue({ value: name, type: IED_NAME_TYPE })
	if (issue) refuseIedName({ name, issue: issue.reason })
}

/** Refuse a name no placed IED may take, saying why: the step of the IED name type that refused it, or `template`. */
function refuseIedName(params: RefuseIedNameParams): never {
	const { name, issue } = params
	return throwDialecteError(SCL_ERRORS.IED_NAME_INVALID, {
		meta: { name, issue },
		detail:
			issue === 'template'
				? `the IED is placed under the type name "${name}": choose the name it takes in the project`
				: `"${name}" is no IED name (${issue})`,
	})
}

/** The name an IED is placed under: the one the consumer chose, else the source IED's. */
export async function readPlacedIedName(params: ReadIedNameParams): Promise<string> {
	if (params.chosen) return params.chosen
	const name = await params.sourceQuery.getAttribute(params.iedRef, { name: NAME_ATTRIBUTE })
	return name ?? ''
}

/**
 * The report instance of a first placement, its IED group waiting for a name when the placement refuses a taken name
 * and the project holds the source IED's (`requiresDecision: 'name-taken'`, `needsName` with the name numbering would
 * write), or the source IED is named `TEMPLATE` (`'name-template'`, the first numbered name free proposed); else as it is.
 */
export async function withNameClaim(
	query: Core.Query<Config>,
	params: WithNameClaimParams,
): Promise<ReportInstance> {
	const { reportInstance, sourceQuery, iedRef, anchor } = params
	const collisions = resolveIedCollisions(params)
	if (collisions !== 'refuse') return reportInstance
	const name = await readPlacedIedName({ sourceQuery, iedRef })
	const claim = params.claim ?? (await readIedNameClaim(query, { anchor, name }))
	const asked = await askedName(query, { anchor, name, claim })
	if (!asked) return reportInstance
	return {
		...reportInstance,
		groups: reportInstance.groups.map(function askName(group) {
			if (group.primary.tagName !== IED_TAG) return group
			return {
				...group,
				requiresDecision: asked.reason,
				needsName: { taken: name, proposal: asked.proposal },
			}
		}),
	}
}

/**
 * Why a placement refusing a taken name asks for one, and the name proposed: the name taken (numbering's proposal), or
 * the type name `TEMPLATE` (the first numbered name free); undefined when the name is free and not `TEMPLATE`.
 */
async function askedName(
	query: Core.Query<Config>,
	params: AskedNameParams,
): Promise<AskedName | undefined> {
	const { anchor, name, claim } = params
	if (claim.taken) return { reason: 'name-taken', proposal: claim.proposal }
	if (name !== TEMPLATE_NAME) return undefined
	const numbered = await readIedNameClaim(query, { anchor, name: `${name}${FIRST_NUMBER_SUFFIX}` })
	return { reason: 'name-template', proposal: numbered.proposal }
}
