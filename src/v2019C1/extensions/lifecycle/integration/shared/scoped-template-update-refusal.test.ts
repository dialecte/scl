import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import { asd as instantiateAsd } from '@/v2019C1/extensions/lifecycle/instantiate/transaction'
import { fsd as instantiateFsd } from '@/v2019C1/extensions/lifecycle/instantiate/transaction'
import { ssd as instantiateSsd } from '@/v2019C1/extensions/lifecycle/instantiate/transaction'
import { asd as updateAsd } from '@/v2019C1/extensions/lifecycle/update/transaction/asd'
import { fsd as updateFsd } from '@/v2019C1/extensions/lifecycle/update/transaction/fsd'
import { ssd as updateSsd } from '@/v2019C1/extensions/lifecycle/update/transaction/ssd'
import { ALL_XMLNS_NAMESPACES, CUSTOM_RECORD_ID_ATTRIBUTE, runSclTestCases } from '@/v2019C1/test'

import type { Config, Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'
import type * as Core from '@dialecte/core'

const id = CUSTOM_RECORD_ID_ATTRIBUTE
const ns = ALL_XMLNS_NAMESPACES

const functionRef = { tagName: 'Function', id: 'function-s' } as Scl.Ref<'Function'>
const applicationRef = {
	tagName: 'Application',
	id: 'application-s',
} as Scl.Ref<'Application'>
const scopeRef = { tagName: 'Bay', id: 'bay-s' } as Scl.Ref<'Bay'>
const anchor = { tagName: 'Substation', id: 'substation-t' } as Scl.Ref<'Substation'>
const sourceInstance = { tagName: 'VoltageLevel', id: 'voltage-level-a' } as Scl.Ref<'VoltageLevel'>
const targetInstance = {
	tagName: 'VoltageLevel',
	id: 'voltage-level-b',
} as Scl.Ref<'VoltageLevel'>
const targetBay = { tagName: 'Bay', id: 'bay-a' } as Scl.Ref<'Bay'>

const sourceXml = /* xml */ `
	<SCL ${ns} ${id}="scoped-source">
		<Header id="template" uuid="template-file-uuid" version="0" revision="1" ${id}="header-s"/>
		<Substation name="TEMPLATE" ${id}="substation-s">
			<VoltageLevel name="TEMPLATE" ${id}="voltage-level-s">
				<Bay name="TEMPLATE" uuid="bay-source-uuid" ${id}="bay-s">
					<Private type="eIEC61850-6-100" ${id}="private-s">
						<eIEC61850-6-100:Application name="HMI" type="DCS" uuid="application-source-uuid" ${id}="application-s">
							<eIEC61850-6-100:FunctionRole name="ROOT" ${id}="role-s">
								<eIEC61850-6-100:FunctionRoleContent ${id}="role-content-s"/>
							</eIEC61850-6-100:FunctionRole>
						</eIEC61850-6-100:Application>
					</Private>
					<Function name="Prot" uuid="function-source-uuid" ${id}="function-s"/>
				</Bay>
			</VoltageLevel>
		</Substation>
	</SCL>
`

const targetXml = /* xml */ `
	<SCL ${ns} ${id}="scoped-target">
		<Header id="project" uuid="project-file-uuid" ${id}="header-t"/>
		<Substation name="S1" ${id}="substation-t">
			<VoltageLevel name="VA" ${id}="voltage-level-a">
				<Bay name="QA1" ${id}="bay-a"/>
			</VoltageLevel>
			<VoltageLevel name="VB" ${id}="voltage-level-b">
				<Bay name="QB1" ${id}="bay-b"/>
			</VoltageLevel>
		</Substation>
	</SCL>
`

type Verb = 'fsd' | 'asd' | 'ssd'
type TestCase = SclTest.BaseXmlTestCase & { verb: Verb }

describe('scoped template update reports - a matching instance elsewhere does not satisfy targetInstance', () => {
	const testCases: SclTest.TestCases<TestCase> = {
		'FSD refuses zero matches in the selected scope': {
			sourceXml,
			targetXml,
			verb: 'fsd',
		},
		'ASD refuses zero matches in the selected scope': {
			sourceXml,
			targetXml,
			verb: 'asd',
		},
		'SSD refuses zero matches in the selected scope': {
			sourceXml,
			targetXml,
			verb: 'ssd',
		},
	}

	async function act({ source, target, testCase }: SclTest.ActParams<TestCase>): Promise<void> {
		if (!target) throw new Error('target required')
		await placeMatchingInstance({
			verb: testCase.verb,
			sourceQuery: source.query,
			target,
		})
		const outcome = await refusalOf(
			reportUpdate({ sourceQuery: source.query, target, verb: testCase.verb }),
		)

		expect(outcome).toEqual(expectedRefusal)
		const count = await lineageCount(target.query, testCase.verb)
		expect(count).toBe(1)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

describe('direct scoped template updates - a matching instance elsewhere does not satisfy targetInstance', () => {
	const testCases: SclTest.TestCases<TestCase> = {
		'FSD refuses zero matches in the selected scope': {
			sourceXml,
			targetXml,
			verb: 'fsd',
		},
		'ASD refuses zero matches in the selected scope': {
			sourceXml,
			targetXml,
			verb: 'asd',
		},
		'SSD refuses zero matches in the selected scope': {
			sourceXml,
			targetXml,
			verb: 'ssd',
		},
	}

	async function act({ source, target, testCase }: SclTest.ActParams<TestCase>): Promise<void> {
		if (!target) throw new Error('target required')
		await placeMatchingInstance({
			verb: testCase.verb,
			sourceQuery: source.query,
			target,
		})
		const outcome = await updateRefusal({
			sourceQuery: source.query,
			target,
			verb: testCase.verb,
		})

		expect(outcome).toEqual(expectedRefusal)
		const count = await lineageCount(target.query, testCase.verb)
		expect(count).toBe(1)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

const expectedRefusal = {
	key: 'TARGET_INSTANCE_REQUIRED',
	detail: expect.stringContaining('(no-instance)'),
	meta: { instances: [], named: targetInstance },
}

async function placeMatchingInstance(params: {
	verb: Verb
	sourceQuery: Core.Query<Config>
	target: SclTest.ActParams<TestCase>['target']
}): Promise<void> {
	const { sourceQuery, target, verb } = params
	if (!target) throw new Error('target required')
	await target.transaction(async (tx) => {
		switch (verb) {
			case 'fsd':
				await instantiateFsd(tx, {
					sourceQuery,
					functionRef,
					targetParent: targetBay,
					scenario: 'instantiate',
				})
				return
			case 'asd':
				await instantiateAsd(tx, {
					sourceQuery,
					applicationRef,
					targetParent: targetBay,
					scenario: 'instantiate',
				})
				return
			case 'ssd':
				await instantiateSsd(tx, {
					sourceQuery,
					scopeRef,
					targetParent: sourceInstance,
					scenario: 'instantiate',
				})
		}
	})
}

async function reportUpdate(params: {
	verb: Verb
	sourceQuery: Core.Query<Config>
	target: NonNullable<SclTest.ActParams<TestCase>['target']>
}): Promise<unknown> {
	const { sourceQuery, target, verb } = params
	switch (verb) {
		case 'fsd':
			return target.query.lifecycle.report({
				verb,
				scenario: 'template',
				sourceQuery,
				ref: functionRef,
				anchor,
				targetInstance,
			})
		case 'asd':
			return target.query.lifecycle.report({
				verb,
				scenario: 'template',
				sourceQuery,
				ref: applicationRef,
				anchor,
				targetInstance,
			})
		case 'ssd':
			return target.query.lifecycle.report({
				verb,
				scenario: 'template',
				sourceQuery,
				ref: scopeRef,
				anchor,
				targetInstance,
			})
	}
}

async function updateRefusal(params: {
	verb: Verb
	sourceQuery: Core.Query<Config>
	target: NonNullable<SclTest.ActParams<TestCase>['target']>
}): Promise<ReturnType<typeof refusal>> {
	const { sourceQuery, target, verb } = params
	let staged = -1
	const outcome = await target.transaction(async (tx) => {
		const updated = updateDirect({ tx, sourceQuery, verb })
		const refused = await refusalOf(updated)
		staged = tx.getStagedOperations().length
		return refused
	})
	expect(staged).toBe(0)
	return outcome
}

async function updateDirect(params: {
	verb: Verb
	sourceQuery: Core.Query<Config>
	tx: Scl.Transaction
}): Promise<unknown> {
	const { sourceQuery, tx, verb } = params
	switch (verb) {
		case 'fsd':
			return updateFsd(tx, {
				sourceQuery,
				functionRef,
				targetParent: anchor,
				scenario: 'template',
				targetInstance,
			})
		case 'asd':
			return updateAsd(tx, {
				sourceQuery,
				applicationRef,
				targetParent: anchor,
				scenario: 'template',
				targetInstance,
			})
		case 'ssd':
			return updateSsd(tx, {
				sourceQuery,
				scopeRef,
				targetParent: anchor,
				scenario: 'template',
				targetInstance,
			})
	}
}

async function refusalOf(action: Promise<unknown>): Promise<ReturnType<typeof refusal>> {
	return action.then(() => ({ key: undefined, detail: undefined, meta: undefined }), refusal)
}

function refusal(error: unknown) {
	const dialecteError = toDialecteError(error)
	return {
		key: dialecteError?.key,
		detail: dialecteError?.detail,
		meta: dialecteError?.meta,
	}
}

async function lineageCount(query: Scl.Query, verb: Verb): Promise<number> {
	const tagName = verb === 'fsd' ? 'Function' : verb === 'asd' ? 'Application' : 'Bay'
	const templateUuid =
		verb === 'fsd'
			? 'function-source-uuid'
			: verb === 'asd'
				? 'application-source-uuid'
				: 'bay-source-uuid'
	const placed = await query.findByAttributes({
		tagName,
		attributes: { templateUuid },
	})
	return placed.length
}
