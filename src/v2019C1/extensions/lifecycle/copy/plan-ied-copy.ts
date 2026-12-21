import { COPY_REFERENCE_GROUP_PREFIX } from './copy.constants'
import { DECIDED_IED_FAMILIES } from './plan-ied-copy.constants'

import { decisionAction } from '@/v2019C1/extensions/lifecycle/engine/decide'
import { readIedNameClaims } from '@/v2019C1/extensions/lifecycle/layers/ied/ied-name-collision'
import { planReferences } from '@/v2019C1/extensions/lifecycle/layers/reference-closure/plan-references'

import type { IedCopyPlan, PlanIedCopyParams } from './plan-ied-copy.types'
import type { Config } from '@/v2019C1/config'
import type { DecisionMap } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type {
	ReferenceFamily,
	ReferencePolicy,
} from '@/v2019C1/extensions/lifecycle/layers/reference-closure/reference-closure.types'
import type * as Core from '@dialecte/core'

/**
 * What copying an IED writes, planned before anything is written: its name, the references it carries to other IEDs and
 * what is done with each. The report and the apply read the same plan. IEDs copied as one set (`alsoRoots`) are one
 * closure: a reference between two of them is `inside`.
 */
export async function planIedCopy(
	query: Core.Query<Config>,
	params: PlanIedCopyParams,
): Promise<IedCopyPlan> {
	const { sourceQuery, ref, anchor, decisions } = params
	const claim =
		params.claim ??
		(await readIedNameClaims(query, { sourceQuery, anchor, ieds: [{ iedRef: ref }] }))[0]
	const references = await planReferences({
		roots: [ref, ...(params.alsoRoots ?? [])].map((root) => ({
			ref: root,
			depth: 'whole' as const,
		})),
		sourceQuery,
		destinationQuery: query,
		policy: copyReferencePolicy({ kept: keptFamilies(decisions) }),
	})
	return { ...references, name: claim.proposal, claim }
}

/** The families whose group the consumer accepted: a group not decided is dropped, as the report suggests. */
export function keptFamilies(decisions: DecisionMap | undefined): ReadonlySet<ReferenceFamily> {
	return new Set(
		DECIDED_IED_FAMILIES.filter(function isAccepted(family) {
			const decision = decisions?.get(`${COPY_REFERENCE_GROUP_PREFIX}${family}`)
			return decision !== undefined && decisionAction(decision) === 'accept'
		}),
	)
}

/**
 * The action per family and class of an IED copy, the same inside one document and from another: what the copy itself
 * holds is kept; the inputs and outputs naming an IED the project holds are kept or dropped as their group says; a binding
 * naming one it lacks is always reduced (an input to a placeholder keeping its internal address); the subscribers of the
 * copy's blocks are left out; associations are kept; a supervision of a block the project holds follows the input group,
 * one of a block it lacks has its reference cleared (a rule consistent with the standard, not dictated by it).
 */
function copyReferencePolicy(params: { kept: ReadonlySet<ReferenceFamily> }): ReferencePolicy {
	const { kept } = params
	return {
		input: boundActions({ family: 'input', kept }),
		output: boundActions({ family: 'output', kept }),
		'client-list': { inside: 'keep', present: 'remove', absent: 'remove' },
		association: { inside: 'keep', present: 'keep', absent: 'keep-listed' },
		supervision: {
			inside: 'keep',
			present: kept.has('input') ? 'keep' : 'reduce',
			absent: 'reduce',
		},
	}
}

/** The actions on an input or an output: see `copyReferencePolicy`. */
function boundActions(params: {
	family: ReferenceFamily
	kept: ReadonlySet<ReferenceFamily>
}): ReferencePolicy['input'] {
	const { family, kept } = params
	return { inside: 'keep', present: kept.has(family) ? 'keep' : 'reduce', absent: 'reduce' }
}
