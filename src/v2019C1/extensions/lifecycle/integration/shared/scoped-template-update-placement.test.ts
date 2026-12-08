import { describe, expect } from 'vitest'

import { asd as updateAsd } from '@/v2019C1/extensions/lifecycle/update/transaction/asd'
import { fsd as updateFsd } from '@/v2019C1/extensions/lifecycle/update/transaction/fsd'
import { readAttributes } from '@/v2019C1/helpers'
import { ALL_XMLNS_NAMESPACES, CUSTOM_RECORD_ID_ATTRIBUTE, runSclTestCases } from '@/v2019C1/test'
import { treeEntriesOf } from '@/v2019C1/test/tree-entries'

import type { Config, Scl } from '@/v2019C1/config'
import type { DiffReport } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'
import type * as Core from '@dialecte/core'

type Verb = 'fsd' | 'asd'
type Selector = 'application' | 'subfunction'
type IsolationCase = SclTest.BaseXmlTestCase & { verb: Verb; selector: Selector }

const id = CUSTOM_RECORD_ID_ATTRIBUTE
const ns = ALL_XMLNS_NAMESPACES

const functionRef = { tagName: 'Function', id: 'function-s' } as Scl.Ref<'Function'>
const applicationRef = {
	tagName: 'Application',
	id: 'application-s',
} as Scl.Ref<'Application'>
const scopeAnchor = { tagName: 'Substation', id: 'substation-t' } as Scl.Ref<'Substation'>
const targetBayA = { tagName: 'Bay', id: 'bay-a' } as Scl.Ref<'Bay'>
const targetBayB = { tagName: 'Bay', id: 'bay-b' } as Scl.Ref<'Bay'>
const voltageLevelA = {
	tagName: 'VoltageLevel',
	id: 'voltage-level-a',
} as Scl.Ref<'VoltageLevel'>
const voltageLevelB = {
	tagName: 'VoltageLevel',
	id: 'voltage-level-b',
} as Scl.Ref<'VoltageLevel'>

const sourceXml = /* xml */ `
	<SCL ${ns} ${id}="scoped-placement-source">
		<Header id="template" uuid="template-file-uuid" version="0" revision="1" ${id}="header-s"/>
		<Substation name="TEMPLATE" ${id}="substation-s">
			<VoltageLevel name="TEMPLATE" ${id}="voltage-level-s">
				<Bay name="TEMPLATE" uuid="bay-source-uuid" ${id}="bay-s">
					<Private type="eIEC61850-6-100" ${id}="private-s">
						<eIEC61850-6-100:Application name="HMI" type="DCS" uuid="application-source-uuid" ${id}="application-s">
							<eIEC61850-6-100:FunctionRole name="ROOT" ${id}="role-s">
								<eIEC61850-6-100:FunctionRoleContent ${id}="role-content-s"><eIEC61850-6-100:FunctionRef function="TEMPLATE/TEMPLATE/TEMPLATE/Prot" functionUuid="function-source-uuid" ${id}="function-ref-s"/></eIEC61850-6-100:FunctionRoleContent>
							</eIEC61850-6-100:FunctionRole>
						</eIEC61850-6-100:Application>
					</Private>
					<Function name="Prot" uuid="function-source-uuid" ${id}="function-s"><SubFunction name="Trip" uuid="subfunction-source-uuid" ${id}="subfunction-s"/></Function>
				</Bay>
			</VoltageLevel>
		</Substation>
	</SCL>
`

const targetXml = /* xml */ `<SCL ${ns} ${id}="scoped-placement-target"><Header id="project" uuid="project-file-uuid" ${id}="header-t"/><Substation name="S1" ${id}="substation-t"><VoltageLevel name="VA" ${id}="voltage-level-a"><Bay name="QA1" ${id}="bay-a"/></VoltageLevel><VoltageLevel name="VB" ${id}="voltage-level-b"><Bay name="QB1" ${id}="bay-b"/></VoltageLevel></Substation></SCL>`

describe('scoped template updates - reports and direct updates remain in the selected scope', () => {
	const testCases: SclTest.TestCases<IsolationCase> = {
		'FSD selected by a SubFunction in A updates only its containing Function': {
			sourceXml,
			targetXml,
			verb: 'fsd',
			selector: 'subfunction',
		},
		'ASD selected by Application A updates only its Application and composed Function': {
			sourceXml,
			targetXml,
			verb: 'asd',
			selector: 'application',
		},
	}

	runSclTestCases.withoutExport({ testCases, act: runIsolationCase })
})

async function runIsolationCase({
	source,
	target,
	testCase,
}: SclTest.ActParams<IsolationCase>): Promise<void> {
	if (!target) throw new Error('target required')
	await placeTwoInstances({ sourceQuery: source.query, target, verb: testCase.verb })
	const targetInstance = await targetInstanceOf({
		target,
		selector: testCase.selector,
	})
	await reviseTemplate({ source, verb: testCase.verb })

	const selected = await instancesInVoltageLevel({
		query: target.query,
		verb: testCase.verb,
		voltageLevel: voltageLevelA,
	})
	const unselected = await instancesInVoltageLevel({
		query: target.query,
		verb: testCase.verb,
		voltageLevel: voltageLevelB,
	})
	const report = await reportScopedUpdate({
		sourceQuery: source.query,
		target,
		verb: testCase.verb,
		targetInstance,
	})
	expectReportInstances({ report, expected: selected })

	await target.transaction(async (tx) => {
		await updateScopedTemplate({
			tx,
			sourceQuery: source.query,
			verb: testCase.verb,
			targetInstance,
		})
	})

	await expectDescriptions({ query: target.query, refs: selected, desc: 'revision 2' })
	await expectDescriptions({ query: target.query, refs: unselected, desc: undefined })
}

async function placeTwoInstances(params: {
	sourceQuery: Core.Query<Config>
	target: NonNullable<SclTest.ActParams<IsolationCase>['target']>
	verb: Verb
}): Promise<void> {
	const { sourceQuery, target, verb } = params
	await target.transaction(async (tx) => {
		for (const targetParent of [targetBayA, targetBayB]) {
			if (verb === 'fsd') {
				await updateFsd(tx, {
					sourceQuery,
					functionRef,
					targetParent,
					scenario: 'instantiate',
				})
			} else {
				await updateAsd(tx, {
					sourceQuery,
					applicationRef,
					targetParent,
					scenario: 'instantiate',
				})
			}
		}
	})
}

async function targetInstanceOf(params: {
	target: NonNullable<SclTest.ActParams<IsolationCase>['target']>
	selector: Selector
}): Promise<Scl.Ref<Scl.ElementsOf>> {
	const { target, selector } = params
	const templateUuid =
		selector === 'subfunction' ? 'subfunction-source-uuid' : 'application-source-uuid'
	const tagName = selector === 'subfunction' ? 'SubFunction' : 'Application'
	const records = await target.query.any.findByAttributes({
		tagName,
		attributes: { templateUuid },
	})
	for (const record of records) {
		const ref = toGenericRef({ record, description: `${selector} in bay A` })
		if (await isIn({ record: ref, ancestor: voltageLevelA, query: target.query })) return ref
	}
	throw new Error(`${selector} in bay A not found`)
}

async function reviseTemplate(params: {
	source: SclTest.ActParams<IsolationCase>['source']
	verb: Verb
}): Promise<void> {
	await params.source.transaction(async (tx) => {
		const refs = params.verb === 'fsd' ? [functionRef] : [applicationRef, functionRef]
		for (const ref of refs) await tx.any.update(ref, { attributes: { desc: 'revision 2' } })
	})
}

async function reportScopedUpdate(params: {
	sourceQuery: Core.Query<Config>
	target: NonNullable<SclTest.ActParams<IsolationCase>['target']>
	verb: Verb
	targetInstance: Scl.Ref<Scl.ElementsOf>
}): Promise<DiffReport> {
	const { sourceQuery, target, targetInstance, verb } = params
	if (verb === 'fsd') {
		return target.query.lifecycle.report({
			verb,
			scenario: 'template',
			sourceQuery,
			ref: functionRef,
			anchor: scopeAnchor,
			targetInstance,
		})
	}
	return target.query.lifecycle.report({
		verb,
		scenario: 'template',
		sourceQuery,
		ref: applicationRef,
		anchor: scopeAnchor,
		targetInstance,
	})
}

async function updateScopedTemplate(params: {
	sourceQuery: Core.Query<Config>
	tx: Scl.Transaction
	verb: Verb
	targetInstance: Scl.Ref<Scl.ElementsOf>
}): Promise<unknown> {
	const { sourceQuery, targetInstance, tx, verb } = params
	if (verb === 'fsd') {
		return updateFsd(tx, {
			sourceQuery,
			functionRef,
			targetParent: scopeAnchor,
			scenario: 'template',
			targetInstance,
		})
	}
	return updateAsd(tx, {
		sourceQuery,
		applicationRef,
		targetParent: scopeAnchor,
		scenario: 'template',
		targetInstance,
	})
}

async function instancesInVoltageLevel(params: {
	query: Scl.Query
	verb: Verb
	voltageLevel: Scl.Ref<'VoltageLevel'>
}): Promise<Scl.Ref<Scl.ElementsOf>[]> {
	const [applications, functions] = await Promise.all([
		params.query.any.findByAttributes({
			tagName: 'Application',
			attributes: { templateUuid: 'application-source-uuid' },
		}),
		params.query.any.findByAttributes({
			tagName: 'Function',
			attributes: { templateUuid: 'function-source-uuid' },
		}),
	])
	const records = params.verb === 'fsd' ? functions : [...applications, ...functions]
	const refs = records.map((record) => toGenericRef({ record, description: record.tagName }))
	const inside = await Promise.all(
		refs.map((record) => isIn({ record, ancestor: params.voltageLevel, query: params.query })),
	)
	return refs.filter((_, index) => inside[index])
}

async function isIn(params: {
	record: Scl.Ref<Scl.ElementsOf>
	ancestor: Scl.Ref<Scl.ElementsOf>
	query: Scl.Query
}): Promise<boolean> {
	if (params.record.id === params.ancestor.id) return true
	const ancestors = await params.query.any.findAncestors(params.record)
	return ancestors.some((candidate) => candidate.id === params.ancestor.id)
}

function toGenericRef(params: {
	record: { id: string; tagName: string } | undefined
	description: string
}): Scl.Ref<Scl.ElementsOf> {
	if (!params.record) throw new Error(`${params.description} not found`)
	return {
		tagName: params.record.tagName,
		id: params.record.id,
	} as Scl.Ref<Scl.ElementsOf>
}

function expectReportInstances(params: {
	report: DiffReport
	expected: readonly Scl.Ref<Scl.ElementsOf>[]
}): void {
	const actual = params.report.instances
		.map((instance) => ({
			tagName: instance.tree.tagName,
			root: instance.rootRef?.id,
			placedFor: instance.placedFor?.id,
		}))
		.sort(compareReportInstances)
	const roots = params.expected
		.map((ref) => ({ tagName: ref.tagName, root: ref.id, placedFor: undefined }))
		.sort(compareReportInstances)
	expect(actual).toEqual(roots)
}

function compareReportInstances(
	left: { tagName: string; root?: string; placedFor?: string },
	right: { tagName: string; root?: string; placedFor?: string },
): number {
	return `${left.tagName}:${left.root}:${left.placedFor}`.localeCompare(
		`${right.tagName}:${right.root}:${right.placedFor}`,
	)
}

async function expectDescriptions(params: {
	query: Scl.Query
	refs: readonly Scl.Ref<Scl.ElementsOf>[]
	desc: string | undefined
}): Promise<void> {
	const tree = await params.query.getSnapshot({ as: 'tree' })
	const records = treeEntriesOf(tree).map((entry) => entry.record)
	for (const ref of params.refs) {
		const record = records.find((candidate) => candidate.id === ref.id)
		const desc = record ? readAttributes({ record, defaults: 'none' }).desc : undefined
		expect(desc, `${ref.tagName} ${ref.id}`).toBe(params.desc)
	}
}
