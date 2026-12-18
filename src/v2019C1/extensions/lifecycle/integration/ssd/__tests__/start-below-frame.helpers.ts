import { findByName, reportAndApply } from '../../integration-helpers'

import { openSclDocument } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { TopologyStructuralTag } from '@/v2019C1/constants'
import type { DiffReport, ReportedElement } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'

export type Named = { tagName: TopologyStructuralTag; name: string }

/** What the case places, then updates from one bay of it. */
export type BelowFrameCase = SclTest.BaseXmlTestCase & {
	/** The next revision of the template. */
	newerXml: string
	/** The element of the template placed first, and the project element it lands on. */
	placed: Named
	placedAt: Named
	/** The element of the template the update names; none: the template's scope as the file gives it. */
	updateRef?: Named
	/** The project element the update starts from. */
	start: Named
	/** The warnings the report gives: the template element and the project instance above the start, by name. */
	warnings: { template: Named; instanceAbove: Named }[]
}

type ProjectParts = Pick<SclTest.ActParams<BelowFrameCase>, 'source' | 'target' | 'project'>

/** The template placed once, then its next revision updated from the start: the report of that update. */
export async function placeThenUpdateFromStart(params: {
	testCase: BelowFrameCase
	parts: ProjectParts
}): Promise<{ report: DiffReport; expectedWarnings: Record<string, unknown>[] }> {
	const { testCase, parts } = params
	const { source, target, project } = parts
	if (!target) throw new Error('target required')
	const anchor = await findByName(target.query, testCase.placedAt)
	const placedRef = await findByName(source.query, testCase.placed)
	await reportAndApply({
		document: target,
		lifecycle: {
			verb: 'ssd',
			sourceQuery: source.query,
			ref: placedRef,
			anchor,
			scenario: 'instantiate',
		},
	})
	const newer = await openSclDocument({ project, xml: testCase.newerXml, label: 'next revision' })
	const updateRef = await updateRefOf({ testCase, newer })
	const startRef = await findByName(target.query, testCase.start)
	const { report } = await reportAndApply({
		document: target,
		lifecycle: {
			verb: 'ssd',
			sourceQuery: newer.query,
			ref: updateRef,
			anchor,
			scenario: 'template',
			targetInstance: startRef,
		},
	})
	const expectedWarnings = await expectedWarningsOf({ testCase, source, target })
	return { report, expectedWarnings }
}

/** The template warnings of a report, as the case reads them: code, reason, template and instance above. */
export function belowFrameWarningsOf(report: DiffReport): Record<string, unknown>[] {
	return (report.warnings ?? [])
		.filter((warning) => String(warning.code) === 'template-part-not-updated')
		.map((warning) => ({ ...warning }))
}

async function updateRefOf(params: {
	testCase: BelowFrameCase
	newer: Awaited<ReturnType<typeof openSclDocument>>
}): Promise<Scl.Ref<TopologyStructuralTag>> {
	const { testCase, newer } = params
	if (testCase.updateRef) return findByName(newer.query, testCase.updateRef)
	const found = await newer.query.lifecycle.sourceRoot.ssd()
	if (found.kind !== 'found') throw new Error('the template names one scope')
	return found.ref as Scl.Ref<TopologyStructuralTag>
}

async function expectedWarningsOf(params: {
	testCase: BelowFrameCase
	source: ProjectParts['source']
	target: NonNullable<ProjectParts['target']>
}): Promise<Record<string, unknown>[]> {
	const { testCase, source, target } = params
	const warnings: Record<string, unknown>[] = []
	for (const { template, instanceAbove } of testCase.warnings) {
		const templateRef = await findByName(source.query, template)
		const instanceRef = await findByName(target.query, instanceAbove)
		warnings.push({
			code: 'template-part-not-updated',
			reason: 'started-below-frame',
			template: toReported(templateRef),
			instance: toReported(instanceRef),
		})
	}
	return warnings
}

function toReported(ref: Scl.Ref<TopologyStructuralTag>): ReportedElement {
	return { tagName: ref.tagName, id: ref.id }
}
