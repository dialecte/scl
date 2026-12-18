import { findByName, reportAndApply } from '../../integration-helpers'

import { toDialecteError } from '@dialecte/core'

import { openSclDocument } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { TopologyStructuralTag } from '@/v2019C1/constants'
import type { DiffReport } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'

export type Named = { tagName: TopologyStructuralTag; name: string }

/** The project holds a placement the case reads, from where the update starts. */
export type InstanceAboveCase = SclTest.BaseXmlTestCase & {
	/** The project, holding the placements, or the document a first placement lands in. */
	targetXml: string
	/** The next revision of the template; none: the template as it is. */
	newerXml?: string
	/** Placed first through the engine: the template element and the project element it lands on. */
	placed?: { named: Named; at: Named; scenario: 'instantiate' | 'fork' }
	/** The element of the template the update names; none: the template's scope as the file gives it. */
	updateRef?: Named
	/** The project element the update starts from. */
	start: Named
	scenario?: 'template' | 'fork'
	/** The refusal the update gives: the project element above the start it names as an instance. */
	refusedAbove?: Named
	/** The warnings the report gives, by name: the template element and the project instance above the start. */
	warnings?: { template: Named; instanceAbove: Named }[]
}

type Parts = Pick<SclTest.ActParams<InstanceAboveCase>, 'source' | 'target' | 'project'>

type Reported = { tagName: string; id?: string }

/** What an update from one element of the project gives, as the case reads it. */
export type StartedOutcome = {
	refusal?: { key: string; reason?: string; instanceAbove?: Reported }
	warnings: { template: Reported; instance: Reported }[]
}

/** The update the case describes, run as a consumer does: reported then applied. */
export async function runStartedUpdate(params: {
	testCase: InstanceAboveCase
	parts: Parts
}): Promise<{ outcome: StartedOutcome; expected: StartedOutcome }> {
	const { testCase, parts } = params
	const { source, target, project } = parts
	if (!target) throw new Error('target required')
	await placeFirst({ testCase, parts })
	const sourceQuery = testCase.newerXml
		? (await openSclDocument({ project, xml: testCase.newerXml, label: 'next revision' })).query
		: source.query
	const ref = await updateRefOf({ testCase, sourceQuery })
	const anchor = await findByName(target.query, testCase.placed?.at ?? testCase.start)
	const startRef = await findByName(target.query, testCase.start)
	const reported = await reportAndApply({
		document: target,
		lifecycle: {
			verb: 'ssd',
			sourceQuery,
			ref,
			anchor,
			scenario: testCase.scenario ?? 'template',
			targetInstance: startRef,
		},
	}).then(
		(result) => ({ report: result.report }),
		(error: unknown) => ({ refusal: refusalOf(error) }),
	)
	const outcome = outcomeOf(reported)
	const expected = await expectedOf({ testCase, source, target })
	return { outcome, expected }
}

async function placeFirst(params: { testCase: InstanceAboveCase; parts: Parts }): Promise<void> {
	const { testCase, parts } = params
	const { placed } = testCase
	const { source, target } = parts
	if (!placed || !target) return
	const ref = await findByName(source.query, placed.named)
	const anchor = await findByName(target.query, placed.at)
	await reportAndApply({
		document: target,
		lifecycle: { verb: 'ssd', sourceQuery: source.query, ref, anchor, scenario: placed.scenario },
	})
}

async function updateRefOf(params: {
	testCase: InstanceAboveCase
	sourceQuery: Parts['source']['query']
}): Promise<Scl.Ref<TopologyStructuralTag>> {
	const { testCase, sourceQuery } = params
	if (testCase.updateRef) return findByName(sourceQuery, testCase.updateRef)
	const found = await sourceQuery.lifecycle.sourceRoot.ssd()
	if (found.kind !== 'found') throw new Error('the template names one scope')
	return found.ref as Scl.Ref<TopologyStructuralTag>
}

function refusalOf(error: unknown): NonNullable<StartedOutcome['refusal']> {
	const refusal = toDialecteError(error)
	if (!refusal) return { key: String(error) }
	const above = refusal.meta?.instanceAbove as Reported | undefined
	return {
		key: refusal.key,
		...(refusal.meta?.reason ? { reason: String(refusal.meta.reason) } : {}),
		...(above ? { instanceAbove: { tagName: above.tagName, id: above.id } } : {}),
	}
}

function outcomeOf(
	reported: { report: DiffReport } | { refusal: NonNullable<StartedOutcome['refusal']> },
): StartedOutcome {
	if ('refusal' in reported) return { refusal: reported.refusal, warnings: [] }
	const warnings = (reported.report.warnings ?? []).filter(
		(warning) => String(warning.code) === 'template-part-not-updated',
	) as unknown as { template: Reported; instance: Reported }[]
	return {
		warnings: warnings.map(({ template, instance }) => ({
			template: { tagName: template.tagName, id: template.id },
			instance: { tagName: instance.tagName, id: instance.id },
		})),
	}
}

async function expectedOf(params: {
	testCase: InstanceAboveCase
	source: Parts['source']
	target: NonNullable<Parts['target']>
}): Promise<StartedOutcome> {
	const { testCase, source, target } = params
	const warnings: StartedOutcome['warnings'] = []
	for (const { template, instanceAbove } of testCase.warnings ?? []) {
		const templateRef = await findByName(source.query, template)
		const instanceRef = await findByName(target.query, instanceAbove)
		warnings.push({
			template: { tagName: templateRef.tagName, id: templateRef.id },
			instance: { tagName: instanceRef.tagName, id: instanceRef.id },
		})
	}
	if (!testCase.refusedAbove) return { warnings }
	const above = await findByName(target.query, testCase.refusedAbove)
	return {
		refusal: {
			key: 'TARGET_INSTANCE_REQUIRED',
			reason: 'no-instance',
			instanceAbove: { tagName: above.tagName, id: above.id },
		},
		warnings,
	}
}
