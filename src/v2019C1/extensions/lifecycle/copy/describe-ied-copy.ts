import { COPY_OWNERSHIP_FILE_TYPE } from './copy-ied.constants'
import { COPY_REFERENCE_GROUP_PREFIX } from './copy.constants'
import { planCopyIdentifiers } from './plan-copy-identifiers'
import { keptFamilies, planIedCopy } from './plan-ied-copy'
import { planOtherProjectEntries } from './plan-other-project-entries'
import { readCopyCommunication } from './read-copy-communication'
import { readCopyRegistrations } from './read-copy-registrations'

import { createDataflowContext } from '@/v2019C1/extensions/dataflow/query/dataflow-context'
import { readIedNameClaims } from '@/v2019C1/extensions/lifecycle/layers/ied/ied-name-collision'
import { planIedOwnership } from '@/v2019C1/extensions/lifecycle/layers/ied/ied-ownership'
import { describeIedCommunication } from '@/v2019C1/extensions/lifecycle/layers/ied/place-ied-communication'
import { PLACEMENT_CUT_WARNING_CODES } from '@/v2019C1/extensions/lifecycle/layers/ied/placement-references.constants'
import { scenarioPolicy } from '@/v2019C1/extensions/lifecycle/scenario-policy'

import type {
	CopyReferenceRow,
	DescribeIedCopiesParams,
	DescribeIedCopyParams,
	IedCopyDescription,
} from './describe-ied-copy.types'
import type { IedCopyPlan } from './plan-ied-copy.types'
import type { RenewedElement } from './renew-identifiers.types'
import type { Config, Scl } from '@/v2019C1/config'
import type {
	DecisionGroup,
	DiffNode,
	ReportWarning,
} from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { ExtractWarning } from '@/v2019C1/extensions/lifecycle/extract/transaction/extract.types'
import type * as Core from '@dialecte/core'

/**
 * What copying an IED writes or lists, read once for the report and the apply alike: the name it takes, what it does with
 * the references it carries to other IEDs (and the registrations it takes on their control blocks when it keeps them),
 * the identifiers it renews, the connections it writes without their addresses, the ownership it takes, and what each of
 * them tells. The consumer's decisions only choose which of the references are kept.
 */
export async function describeIedCopy(
	query: Core.Query<Config>,
	params: DescribeIedCopyParams,
): Promise<IedCopyDescription> {
	const { ref, claim, ...rest } = params
	const [description] = await describeIedCopies(query, {
		...rest,
		refs: [ref],
		...(claim ? { claims: [claim] } : {}),
	})
	return description
}

/**
 * {@link describeIedCopy} of several IEDs copied as one set, in the order given: one closure (a reference between two of
 * them is kept and follows the copies), the identifiers each renews taken by the next, one group per family of the
 * references leaving the set (on the first description). A set of one is the description of that IED.
 */
export async function describeIedCopies(
	query: Core.Query<Config>,
	params: DescribeIedCopiesParams,
): Promise<IedCopyDescription[]> {
	const { sourceQuery, copySource, refs, anchor, decisions } = params
	const [first, ...others] = refs
	const claims =
		params.claims ??
		(await readIedNameClaims(query, {
			sourceQuery,
			anchor,
			ieds: refs.map((iedRef) => ({ iedRef })),
		}))
	const planned = await planIedCopy(query, {
		sourceQuery,
		ref: first,
		alsoRoots: others,
		anchor,
		decisions,
		claim: claims[0],
	})
	const destinationSection = await createDataflowContext(query).iedSection()
	const sourceSection =
		copySource === 'same-document'
			? destinationSection
			: await createDataflowContext(sourceQuery).iedSection()
	const descriptions: IedCopyDescription[] = []
	const rowsOfSet: CopyReferenceRow[] = []
	const renewedBefore: RenewedElement[] = []
	for (const [at, ref] of refs.entries()) {
		const claim = claims[at]
		const communication = await readCopyCommunication(sourceQuery, {
			iedRef: ref,
			sourceName: claim.sourceName,
		})
		const communicationDiff = await describeIedCommunication(query, {
			description: communication.description,
			sourceSubNetworks: communication.sourceSubNetworks,
			sourceQuery,
			iedRef: ref,
			anchor,
			matchKey: scenarioPolicy({ scenario: 'copy' }).matchKey,
			diffPolicy: params.diffPolicy,
			placeholderLineages: params.placeholderLineages,
			iedName: claim.proposal,
			copySource,
		})
		const { rows, registrations } = await readCopyRegistrations(query, {
			communicationDiff,
			sourceQuery,
			copySource,
			ref,
			plan: planned,
			claim,
			sourceSection,
			destinationSection,
		})
		rowsOfSet.push(...rows)
		const otherProjectEntries = await planOtherProjectEntries(query, { sourceQuery, ref })
		const plan = await withFallback(query, {
			...params,
			ref,
			alsoRoots: refs.filter((other) => other.id !== ref.id),
			claim,
			plan: { ...planned, leaveOut: new Set([...planned.leaveOut, ...otherProjectEntries]) },
			fallback: new Set([...registrations.fallback, ...registrations.fallbackSupervisions]),
		})
		const renewals = await planCopyIdentifiers(query, {
			sourceSection,
			destinationSection,
			iedId: ref.id ?? '',
			rename: { from: claim.sourceName, to: claim.proposal },
			alsoTaken: renewedBefore,
		})
		renewedBefore.push(...renewals)
		const ownership = await planIedOwnership({
			sourceQuery,
			iedRef: ref,
			destinationQuery: query,
			fileType: COPY_OWNERSHIP_FILE_TYPE,
		})
		descriptions.push({
			plan,
			claim,
			renewals,
			communication,
			communicationDiff,
			registrations,
			groups: [],
			leaveOut: new Set([...plan.leaveOut, ...communication.addressIds]),
			edits: plan.edits,
			ownership,
			warnings: [
				// the closure's warnings are the set's: carried by the first description alone
				...(at === 0 ? plan.warnings.filter(isCopyWarning) : []),
				// a block that cannot register the copy matters only once its inputs are kept: the row's registration tells it before
				...(keptFamilies(decisions).has('input') ? registrations.warnings : []),
				...communication.holders.map((source): ReportWarning => ({
					code: 'address-not-carried',
					source,
				})),
				...(ownership ? [ownership.warning] : []),
			],
		})
	}
	// what the set keeps naming outside it is decided once, by the first description's group
	descriptions[0] = { ...descriptions[0], groups: referenceGroups({ rows: rowsOfSet }) }
	return descriptions
}

/**
 * The plan, with the inputs bound to a block that cannot register the copy written as the group's skip writes them,
 * when the consumer keeps the inputs: nothing else of the plan changes.
 */
async function withFallback(
	query: Core.Query<Config>,
	params: DescribeIedCopyParams & {
		alsoRoots: readonly Scl.Ref<'IED'>[]
		plan: IedCopyPlan
		fallback: ReadonlySet<string>
	},
): Promise<IedCopyPlan> {
	const { plan, fallback, decisions } = params
	if (fallback.size === 0 || !keptFamilies(decisions).has('input')) return plan
	const dropped = await planIedCopy(query, { ...params, decisions: undefined })
	return {
		...plan,
		leaveOut: new Set([
			...plan.leaveOut,
			...[...dropped.leaveOut].filter((id) => fallback.has(id)),
		]),
		edits: [
			...plan.edits.filter((edit) => !fallback.has(edit.ref.id ?? '')),
			...dropped.edits.filter((edit) => fallback.has(edit.ref.id ?? '')),
		],
	}
}

/** Whether a warning of the plan is one a copy lists (those of the IED families). */
function isCopyWarning(
	warning: ExtractWarning,
): warning is Extract<ReportWarning, { code: string }> & ExtractWarning {
	return (PLACEMENT_CUT_WARNING_CODES as readonly string[]).includes(warning.code)
}

/** One group per family whose references name an IED the project holds: dropped by default, kept when accepted. */
function referenceGroups(params: { rows: readonly CopyReferenceRow[] }): DecisionGroup[] {
	const byFamily = Map.groupBy(params.rows, ({ family }) => family)
	return [...byFamily].map(function groupOf([family, rows]): DecisionGroup {
		const [primary, ...companions] = rows.map(nodeOf)
		return {
			id: `${COPY_REFERENCE_GROUP_PREFIX}${family}`,
			change: 'added',
			title: `keep references ${family}`,
			primary,
			companions,
			dependsOn: [],
			suggestedAction: 'skip',
			kind: 'references',
			references: rows.map(({ family: _family, ...row }) => row),
		}
	})
}

/** A reference's holder as a report node: written by the copy as the IED's group writes it. */
function nodeOf(row: CopyReferenceRow): DiffNode {
	return {
		change: 'added',
		tagName: row.holder.tagName,
		sourceRef: row.holder,
		children: [],
	}
}
