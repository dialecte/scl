/// <reference types="vite/client" />
import isdTemplateSupervised from '../../integration/ied/fixtures/isd-template-of-a-bay-controller-revised-with-a-supervision-function.xml?raw'
import { mappingsOf } from './__tests__/update-matches-by-name-test-steps'
import projectNorthWithItsOwnSupervision from './fixtures/project-north-with-bcu1-placed-from-the-template-first-revision-and-its-own-function-supervision.xml?raw'
import {
	atSuggestedAction,
	groupLines,
	iedNamed,
	openDocument,
} from './ied-template-base-test-steps'

import { expect } from 'vitest'

import { projectRoot } from '@/v2019C1/extensions/lifecycle/apply/ied-placement-test-steps'
import { readAttribute } from '@/v2019C1/helpers'
import { runSclTestCases } from '@/v2019C1/test'

import type { Config } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'
import type * as Core from '@dialecte/core'

type SupervisionRead = { name: string; templateUuid: string }

const TEMPLATE_FUNCTION_UUID = 'a0000000-0000-4000-8000-000000000007'

// An IED update is not one of the three verbs the name match is offered for: the specification beside the IED keeps
// adding a template function next to a project function of the same name that carries no lineage.
const testCases: SclTest.TestCases = {
	'an IED update from a template adding a function the project also made by name → no match choice, the function is added beside the project s own':
		{
			sourceXml: isdTemplateSupervised,
			targetXml: projectNorthWithItsOwnSupervision,
		},
}

async function act({
	project,
	target,
	testCase,
}: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<void> {
	if (!target) throw new Error('target required')
	const sourceQuery = await openDocument({
		project,
		xml: testCase.sourceXml,
		fileName: 'BCU_Template.isd',
	})
	const [specification] = await sourceQuery.findByAttributes({
		tagName: 'IED',
		attributes: { name: 'SPECIFICATION' },
	})
	if (!specification) throw new Error('no specification')
	const lifecycle = {
		verb: 'ied',
		sourceQuery,
		ref: { tagName: 'IED', id: specification.id },
		anchor: await projectRoot(target.query),
		scenario: 'template',
		targetInstance: await iedNamed({ query: target.query, name: 'BCU1' }),
	} as const
	const report = await target.query.lifecycle.report(lifecycle)
	expect(mappingsOf(report).filter((mapping) => mapping.kind === 'match')).toEqual([])
	expect(groupLines(report).filter((line) => line.tagName === 'Function')).toMatchObject([
		{ change: 'added', tagName: 'Function' },
	])
	await target.transaction(async function applyUpdate(tx) {
		await tx.lifecycle.apply({
			...lifecycle,
			report,
			resolution: { decisions: atSuggestedAction(report) },
		})
	})
	const supervisions = await supervisionsOf(target.query)
	expect(supervisions).toEqual([
		{ name: 'Supervision', templateUuid: '' },
		{ name: 'Supervision_1', templateUuid: TEMPLATE_FUNCTION_UUID },
	])
}

/** The functions named Supervision, with the template lineage each carries, by name. */
async function supervisionsOf(query: Core.Query<Config>): Promise<SupervisionRead[]> {
	const functions = await query.getRecordsByTagName('Function')
	return functions
		.map((record) => ({
			name: readAttribute({ record, name: 'name', defaults: 'none' }),
			templateUuid: readAttribute({ record, name: 'templateUuid', defaults: 'none' }),
		}))
		.filter((read) => read.name.startsWith('Supervision'))
		.sort((left, right) => left.name.localeCompare(right.name))
}

runSclTestCases.withoutExport({ testCases, act })
