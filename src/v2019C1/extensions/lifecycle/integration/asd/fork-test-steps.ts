import {
	canonicalElement,
	findByUuid,
	listCompanions,
	listGroups,
	reportAndApply,
} from '../integration-helpers'

import { expect } from 'vitest'

import { readAttribute } from '@/v2019C1/helpers'
import { openSclDocument } from '@/v2019C1/test'
import { treeEntriesOf } from '@/v2019C1/test/tree-entries'

import type { ForkTestCase } from './fork-test-steps.types'
import type { Scl } from '@/v2019C1/config'
import type { LifecycleTarget } from '@/v2019C1/extensions/lifecycle/contract.types'
import type { DiffReport } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'

/** The act of a fork case: report and apply the update, forks after it, then the instances and groups the case says. */
export async function forkAct({
	testCase,
	project,
	source,
	target,
}: SclTest.ActParams<ForkTestCase>): Promise<SclTest.ActResult> {
	if (!target) throw new Error('target required')
	const anchor =
		'uuid' in testCase.anchor
			? await findByUuid(target.query, { tagName: 'Bay', uuid: testCase.anchor.uuid })
			: ({ tagName: 'Bay', id: testCase.anchor.id } as Scl.Ref<'Bay'>)
	async function lifecycleFrom(params: {
		sourceQuery: Scl.Query
		baseQuery: Scl.Query | undefined
	}): Promise<LifecycleTarget> {
		const applicationRef = await findByUuid(params.sourceQuery, {
			tagName: 'Application',
			uuid: testCase.applicationUuid,
		})
		const common = {
			verb: 'asd' as const,
			sourceQuery: params.sourceQuery,
			ref: applicationRef,
			anchor,
			...(testCase.targetInstance
				? { targetInstance: { tagName: 'Bay', id: testCase.targetInstance } as Scl.Ref<'Bay'> }
				: {}),
		}
		if (testCase.scenario) return { ...common, scenario: testCase.scenario }
		return {
			...common,
			scenario: 'fork',
			...(params.baseQuery ? { baseQuery: params.baseQuery } : {}),
		}
	}

	async function openRevision(xml: string | undefined, label: string) {
		return xml ? openSclDocument({ project, xml, label }) : undefined
	}
	const before = await target.query.getSnapshot({ as: 'tree' })

	const base = await openRevision(testCase.baseXml, 'previous revision')
	const lifecycle = await lifecycleFrom({ sourceQuery: source.query, baseQuery: base?.query })
	const { report } = await reportAndApply({ document: target, lifecycle })
	const matched = await readInstanceUuids({ query: target.query, report })
	expect(matched.sort()).toEqual(testCase.expectedInstances)
	if (!testCase.scenario) expect(report.revisionBase).toBe(base ? 'given' : 'absent')
	expect(listGroups(report)).toEqual(testCase.expectedGroups)
	if (testCase.expectedCompanions) {
		expect(listCompanions(report)).toEqual(testCase.expectedCompanions)
	}

	for (const next of testCase.nextForks ?? []) {
		const nextRevision = await openRevision(next.sourceXml, 'next revision')
		const nextBase = await openRevision(next.baseXml, 'previous revision')
		const nextLifecycle = await lifecycleFrom({
			sourceQuery: (nextRevision ?? source).query,
			baseQuery: nextBase?.query,
		})
		await reportAndApply({ document: target, lifecycle: nextLifecycle })
	}

	const after = await target.query.getSnapshot({ as: 'tree' })
	for (const uuid of testCase.expectedAsBefore ?? []) {
		expect(canonicalElement({ tree: after, uuid }), uuid).toBe(
			canonicalElement({ tree: before, uuid }),
		)
	}

	return { assertOn: 'target' }
}

/** The uuid of the element each report instance matched in the project, none for a first placement. */
async function readInstanceUuids(params: {
	query: Scl.Query
	report: DiffReport
}): Promise<(string | undefined)[]> {
	const { query, report } = params
	const tree = await query.getSnapshot({ as: 'tree' })
	const entries = treeEntriesOf(tree)
	return report.instances.map(function uuidOf(instance) {
		const matched = entries.find((entry) => entry.record.id === instance.rootRef?.id)
		return matched
			? readAttribute({ record: matched.record, name: 'uuid', defaults: 'none' }) || undefined
			: undefined
	})
}
