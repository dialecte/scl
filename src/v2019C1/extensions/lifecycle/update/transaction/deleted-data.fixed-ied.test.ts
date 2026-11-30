import templateWithoutQuality from '../../engine/fixtures/deleted-data/breaker-template-without-quality.xml?raw'
import isdTemplateRevised from '../../integration/ied/fixtures/isd-template-of-a-bay-controller-revised.xml?raw'
import projectNorthWithAFixSub1 from './fixtures/project-north-with-bcu1-and-a-fix-sub1-subscribing-to-it.xml?raw'
import projectSubscribedToByAFixIed from './fixtures/project-with-a-breaker-subscribed-to-by-a-fix-ied.xml?raw'

import { describe, expect } from 'vitest'

import { diff } from '@/v2019C1/extensions/lifecycle/engine/diff'
import { readDiffPolicy } from '@/v2019C1/extensions/lifecycle/engine/diff-policy'
import { reconcile } from '@/v2019C1/extensions/lifecycle/engine/reconcile'
import { runSclTestCases } from '@/v2019C1/test'

import type { Config, Scl } from '@/v2019C1/config'
import type { DecisionGroup } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'
import type * as Core from '@dialecte/core'

const sourceRootRef = { tagName: 'IED', id: 'ied-s' } as Scl.Ref<'IED'>
const instanceRootRef = { tagName: 'IED', id: 'ied-t' } as Scl.Ref<'IED'>

// project-with-a-breaker-subscribed-to-by-a-fix-ied.xml: IED7's data set holds the breaker's stVal (template) and q
// (project-added); IED8, holding the fix engineering right, names IED7's breaker Pos.q by uuid through its GOOSE. The
// template's breaker type has no q.
//
// A reference inside a fix IED naming data the update deletes is never written: it is no decision of its own, the
// deletion does not wait for it, and the deleting group lists it kept (`eng-right-fix`).
describe('diff - a reference inside a fix IED to data the update retypes away is listed kept, no decision', () => {
	type TestCase = SclTest.BaseXmlTestCase & {
		targetXml: string
		/** Each decision group, as `<change> <tag>:<id> <action>[ requires <reason>][ needs <tag>:<id>, ...]`. */
		groups: string[]
		/** The side effects listed kept, as `<group primary> <tag>:<id> <effect> <kept>`. */
		kept: string[]
	}

	const testCases: SclTest.TestCases<TestCase> = {
		"the breaker type drops the quality → the fix IED8's input no group, listed kept under the type change":
			{
				sourceXml: templateWithoutQuality,
				targetXml: projectSubscribedToByAFixIed,
				groups: [
					'modified LN:xcbr-t accept needs FCDA:fq-t',
					'target-only FCDA:fq-t skip requires names-deleted-data',
				],
				kept: ['LN:xcbr-t ExtRef:ext8 cleared eng-right-fix'],
			},
	}

	async function act({ testCase, source, target }: SclTest.ActParams<TestCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const report = await diff({
			sourceQuery: source.query,
			targetQuery: target.query,
			sourceRootRef,
			instanceRootRef,
			diffPolicy: readDiffPolicy({}),
		})
		expect(
			report.groups.map((group) => describeGroup({ group, groups: report.groups })).sort(),
		).toEqual(testCase.groups)
		expect(report.groups.flatMap(describeKept)).toEqual(testCase.kept)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// Every change accepted, the fix IED8's input is left as it is: it keeps its source naming the quality.
describe('reconcile - a reference inside a fix IED to data the update retypes away is left as it is', () => {
	const testCases: SclTest.TestCases = {
		"the quality's deletion accepted, the fix IED8's input among the accepted ids → the entry removed, the input unchanged":
			{
				sourceXml: templateWithoutQuality,
				targetXml: projectSubscribedToByAFixIed,
				expectedQueries: [
					'//default:IED[@name="IED8"]//default:ExtRef[@intAddr="posQ"][@daName="q"][@lnUuid="xcbr-ins"][@srcCBUuid="gc-ins"]',
				],
				unexpectedQueries: ['//default:FCDA[@daName="q"]'],
			},
	}

	async function act({
		source,
		target,
	}: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		await target.transaction(async function reconcileInstance(tx) {
			await reconcile(tx, {
				sourceQuery: source.query,
				sourceRootRef,
				instanceRootRef,
				accepted: {
					sourceIds: new Set(['xcbr-s']),
					instanceIds: new Set(['fq-t', 'ext8']),
					typeChangeIds: new Set(['xcbr-s']),
				},
				matchKey: 'templateUuid',
				identityMode: 'stamp-template',
				bumpsCollisions: true,
				removalBase: { kind: 'lineage' },
				namesFollow: 'project',
			})
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// The report of an S-IED update lists, under the group removing PTRC, the fix SUB1's input naming it as a side effect
// kept: the removal leaves it as it is.
describe('query.lifecycle.report - the removal side effects list a fix IED reference kept', () => {
	const testCases: SclTest.TestCases = {
		"the revision dropping PTRC, the fix SUB1 naming PTRC1.Tr.general → that input a side effect kept of PTRC's removal":
			{ sourceXml: isdTemplateRevised, targetXml: projectNorthWithAFixSub1 },
	}

	async function act({
		project,
		target,
		testCase,
	}: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const imported = await project.importFile(
			new File([testCase.sourceXml], 'BCU_Template.isd', { type: 'text/xml' }),
		)
		const sourceQuery = project.openDocument(imported.documentId).query
		const specification = await iedNamed({ query: sourceQuery, name: 'SPECIFICATION' })
		const root = await target.query.getRoot()
		const bcu1 = await iedNamed({ query: target.query, name: 'BCU1' })
		const report = await target.query.lifecycle.report({
			verb: 'ied',
			sourceQuery,
			ref: specification,
			anchor: { tagName: 'SCL', id: root.id },
			scenario: 'template',
			targetInstance: bcu1,
		})
		const groups = report.instances.flatMap((instance) => instance.groups)
		expect(groups.flatMap(describeKept).map((kept) => kept.replace(/:\S+/g, ''))).toEqual([
			'LN ExtRef deleted eng-right-fix',
		])
	}

	runSclTestCases.withoutExport({ testCases, act })
})

/** A decision group as `<change> <tag>:<id> <action>[ requires <reason>][ needs <tag>:<id>, ...]`. */
function describeGroup(params: { group: DecisionGroup; groups: readonly DecisionGroup[] }): string {
	const { group, groups } = params
	const requires = group.requiresDecision ? ` requires ${group.requiresDecision}` : ''
	const needs = group.dependsOn
		.map((dependencyId) => groups.find((candidate) => candidate.id === dependencyId))
		.map((dependency) => (dependency ? primaryKey(dependency) : 'unknown'))
		.sort()
	const needed = needs.length > 0 ? ` needs ${needs.join(', ')}` : ''
	return [`${group.change} ${primaryKey(group)} ${group.suggestedAction}`, requires, needed].join(
		'',
	)
}

/** Each side effect of a group listed kept, as `<group primary> <tag>:<id> <effect> <kept>`. */
function describeKept(group: DecisionGroup): string[] {
	return (group.sideEffects ?? []).flatMap((sideEffect) =>
		sideEffect.kept
			? [
					`${primaryKey(group)} ${sideEffect.element.tagName}:${sideEffect.element.id} ${sideEffect.effect} ${sideEffect.kept}`,
				]
			: [],
	)
}

/** The primary of a group as `<tag>:<id>`, the project's element when it has one. */
function primaryKey(group: DecisionGroup): string {
	const ref = group.primary.instanceRef ?? group.primary.sourceRef
	return `${group.primary.tagName}:${ref?.id}`
}

/** The IED of a document named so. */
async function iedNamed(params: {
	query: Core.Query<Config>
	name: string
}): Promise<Scl.Ref<'IED'>> {
	const [ied] = await params.query.findByAttributes({
		tagName: 'IED',
		attributes: { name: params.name },
	})
	if (!ied) throw new Error(`no IED ${params.name}`)
	return { tagName: 'IED', id: ied.id }
}
