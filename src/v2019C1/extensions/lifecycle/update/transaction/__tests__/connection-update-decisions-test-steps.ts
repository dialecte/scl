import { reportOfTheUpdate } from '../connection-landings-test-steps'
import { BAY1_P1 } from '../connection-landings-test-steps.constants'

import { expect } from 'vitest'

import { onlyIed, projectRoot } from '@/v2019C1/extensions/lifecycle/apply/ied-placement-test-steps'
import { readAttribute } from '@/v2019C1/helpers'

import type { UpdateParams } from '../connection-landings-test-steps.types'
import type {
	NamedDecisions,
	SourceGroupIds,
	SourceGroupIdsParams,
	UpdateNamingGroupsParams,
} from './connection-update-decisions-test-steps.types'
import type { DecisionMap } from '@/v2019C1/extensions/lifecycle/engine/diff.types'

/**
 * The group ids the update of the connection of AP1 expects, read from the source records (never written as uuids):
 * the `GSE` of the control block gcb1 and the `SMV` of the control block svc1 (undefined when the source holds none).
 */
export async function sourceGroupIds(params: SourceGroupIdsParams): Promise<SourceGroupIds> {
	const { sourceQuery } = params
	const gses = await sourceQuery.getRecordsByTagName('GSE')
	const smvs = await sourceQuery.getRecordsByTagName('SMV')
	const gse = gses.find((record) => readAttribute({ record, name: 'cbName' }) === 'gcb1')
	const smv = smvs.find((record) => readAttribute({ record, name: 'cbName' }) === 'svc1')
	return {
		GSE: gse ? `GSE:${gse.id}` : undefined,
		SMV: smv ? `SMV:${smv.id}` : undefined,
	}
}

/** The update of BAY1_P1 from the case's ICD, the report given and NO decisions: the default policy writes what the report says. */
export async function updateWithoutDecisions(params: UpdateParams): Promise<void> {
	const { target, sourceQuery, options } = params
	const iedRef = await onlyIed({ sourceQuery })
	const anchor = await projectRoot(target.query)
	const report = await reportOfTheUpdate(params)
	await target
		.transaction(async function updateTheIed(tx) {
			await tx.lifecycle.update.ied({
				sourceQuery,
				iedRef,
				anchor,
				fileType: 'ICD',
				targetInstance: BAY1_P1,
				report,
				...options,
			})
		})
		.catch(function refused(error: unknown): never {
			return expect.fail(`the update was refused: ${String(error)}`)
		})
}

/**
 * The update of BAY1_P1 from the case's ICD with decisions for every group the report lists (`decide`) and for the
 * groups named by id, built from the source records: a named group the report does not list is refused (`DECISION_UNKNOWN`).
 */
export async function updateNamingGroups(params: UpdateNamingGroupsParams): Promise<void> {
	const { target, sourceQuery, options, decide, named } = params
	const iedRef = await onlyIed({ sourceQuery })
	const anchor = await projectRoot(target.query)
	const report = await reportOfTheUpdate(params)
	const ids = await sourceGroupIds({ sourceQuery })
	const decisions: DecisionMap = new Map([
		...report.instances
			.flatMap((instance) => instance.groups)
			.map((group) => [group.id, decide(group)] as const),
		...Object.entries(named).map(
			([tag, action]) =>
				[
					ids[tag as keyof NamedDecisions] ??
						expect.fail(`the source holds no ${tag} of a control block`),
					action,
				] as const,
		),
	])
	await target
		.transaction(async function updateTheIed(tx) {
			await tx.lifecycle.update.ied({
				sourceQuery,
				iedRef,
				anchor,
				fileType: 'ICD',
				targetInstance: BAY1_P1,
				report,
				decisions,
				...options,
			})
		})
		.catch(function refused(error: unknown): never {
			return expect.fail(`the update was refused: ${String(error)}`)
		})
}

/** The access point the source's GSE of gcb1 sits in. */
export async function accessPointOfSourceGse(
	params: SourceGroupIdsParams,
): Promise<string | undefined> {
	const { sourceQuery } = params
	const gse = (await sourceQuery.getRecordsByTagName('GSE')).find(
		(record) => readAttribute({ record, name: 'cbName' }) === 'gcb1',
	)
	const connections = await sourceQuery.getRecordsByTagName('ConnectedAP')
	const connection = connections.find((record) => record.id === gse?.parent?.id)
	return connection ? readAttribute({ record: connection, name: 'apName' }) : undefined
}
