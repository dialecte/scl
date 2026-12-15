import { BAY1_P1 } from '../connection-landings-test-steps.constants'
import { reportOrFail } from '../ied-template-base-test-steps'

import { toDialecteError } from '@dialecte/core'
import { expect } from 'vitest'

import { onlyIed, projectRoot } from '@/v2019C1/extensions/lifecycle/apply/ied-placement-test-steps'
import { readAttribute } from '@/v2019C1/helpers'

import type { UpdateParams } from '../connection-landings-test-steps.types'
import type {
	ApplyLeavingOutParams,
	DependencyTag,
	GroupRef,
	NamedGroup,
	UpdateNamingParams,
} from './connection-update-dependencies-test-steps.types'
import type { ApplyResult } from '@/v2019C1/extensions/lifecycle/apply/apply.types'
import type { DecisionMap, DiffReport } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { DialecteError } from '@dialecte/core'

/** The attribute that tells one record of a tag from another, in the case's source. */
const NAME_ATTRIBUTE_OF_TAG: Record<DependencyTag, string> = {
	GSE: 'cbName',
	SMV: 'cbName',
	GSEControl: 'name',
	SampledValueControl: 'name',
	P: 'type',
}

/**
 * What leads a group id: the groups of the IED's own tree are scoped by the project instance they change
 * (`<instance id>::<tag>:<id>`), the groups of a held connection are not.
 */
const SCOPE_OF_TAG: Record<DependencyTag, string> = {
	GSE: '',
	SMV: '',
	P: '',
	GSEControl: `${BAY1_P1.id}::`,
	SampledValueControl: `${BAY1_P1.id}::`,
}

/** The id of the group made of the source record `group` tells: `[<instance id>::]<tag>:<source record id>`. */
export async function groupIdOf(
	params: Pick<UpdateParams, 'sourceQuery'> & { group: GroupRef },
): Promise<string> {
	const { sourceQuery, group } = params
	const records = await sourceQuery.getRecordsByTagName(group.tag)
	const attribute = NAME_ATTRIBUTE_OF_TAG[group.tag]
	const record = records.find(
		(candidate) => readAttribute({ record: candidate, name: attribute }) === group.name,
	)
	return `${SCOPE_OF_TAG[group.tag]}${group.tag}:${record?.id ?? expect.fail(`the source holds no ${group.tag} ${group.name}`)}`
}

/** The report of the update of BAY1_P1 from the case's ICD, under the policy asked. */
export async function reportOfTheUpdateUnder(
	params: Pick<UpdateParams, 'target' | 'sourceQuery'> & { decisionPolicy?: 'every-change' },
): Promise<DiffReport> {
	const { target, sourceQuery, decisionPolicy } = params
	const iedRef = await onlyIed({ sourceQuery })
	const anchor = await projectRoot(target.query)
	return reportOrFail(
		target.query.lifecycle.report({
			verb: 'ied',
			sourceQuery,
			ref: iedRef,
			anchor,
			targetInstance: BAY1_P1,
			decisionPolicy,
		}),
	)
}

/** The groups a report lists. */
export function groupsOf(report: DiffReport) {
	return report.instances.flatMap((instance) => instance.groups)
}

/** Every group the report lists accepted, then the groups named decided as they say. */
async function decisionsNaming(
	params: Pick<UpdateParams, 'sourceQuery'> & { report: DiffReport; named: NamedGroup[] },
): Promise<DecisionMap> {
	const { sourceQuery, report, named } = params
	const namedDecisions = await Promise.all(
		named.map(async (group) => [await groupIdOf({ sourceQuery, group }), group.action] as const),
	)
	return new Map([
		...groupsOf(report).map((group) => [group.id, 'accept'] as const),
		...namedDecisions,
	])
}

/** The update of BAY1_P1 with the report made and the decisions of `decisionsNaming`; what refuses it, else undefined. */
export async function updateNamingGroupsRefusal(
	params: UpdateNamingParams,
): Promise<DialecteError | undefined> {
	const { target, sourceQuery, named } = params
	const iedRef = await onlyIed({ sourceQuery })
	const anchor = await projectRoot(target.query)
	const report = await reportOfTheUpdateUnder(params)
	const decisions = await decisionsNaming({ sourceQuery, report, named })
	return target
		.transaction(async function updateTheIed(tx) {
			await tx.lifecycle.update.ied({
				sourceQuery,
				iedRef,
				anchor,
				fileType: 'ICD',
				targetInstance: BAY1_P1,
				report,
				decisions,
			})
		})
		.then(
			() => undefined,
			(error: unknown) => toDialecteError(error),
		)
}

/** The same update, the case failing on a refusal. */
export async function updateNamingGroups(params: UpdateNamingParams): Promise<void> {
	const refusal = await updateNamingGroupsRefusal(params)
	expect(refusal, `the update was refused: ${refusal?.key}`).toBeUndefined()
}

/** The apply of the update under `every-change`, no decisions given: what it returns. */
export async function applyUnderEveryChangeWithoutDecisions(
	params: Pick<UpdateParams, 'target' | 'sourceQuery'>,
): Promise<ApplyResult> {
	const { target, sourceQuery } = params
	const lifecycle = await lifecycleOf(params)
	const report = await reportOfTheUpdateUnder({ ...params, decisionPolicy: 'every-change' })
	let result: ApplyResult | undefined
	await target.transaction(async function applyTheUpdate(tx) {
		result = await tx.lifecycle.apply({ ...lifecycle, sourceQuery, report })
	})
	return result ?? expect.fail('the apply returned nothing')
}

/** The apply of the update under `every-change`, every group decided but the ones named: what refuses it. */
export async function applyLeavingOutRefusal(
	params: ApplyLeavingOutParams,
): Promise<DialecteError | undefined> {
	const { target, sourceQuery, leaveOut } = params
	const lifecycle = await lifecycleOf(params)
	const report = await reportOfTheUpdateUnder({ ...params, decisionPolicy: 'every-change' })
	const leftOutIds = await Promise.all(leaveOut.map((group) => groupIdOf({ sourceQuery, group })))
	const decisions: DecisionMap = new Map(
		groupsOf(report)
			.filter((group) => !leftOutIds.includes(group.id))
			.map((group) => [group.id, 'accept'] as const),
	)
	return target
		.transaction(async function applyTheUpdate(tx) {
			await tx.lifecycle.apply({ ...lifecycle, report, resolution: { decisions } })
		})
		.then(
			() => undefined,
			(error: unknown) => toDialecteError(error),
		)
}

async function lifecycleOf(params: Pick<UpdateParams, 'target' | 'sourceQuery'>) {
	const { target, sourceQuery } = params
	const ref = await onlyIed({ sourceQuery })
	const anchor = await projectRoot(target.query)
	return { verb: 'ied', sourceQuery, ref, anchor, targetInstance: BAY1_P1 } as const
}
