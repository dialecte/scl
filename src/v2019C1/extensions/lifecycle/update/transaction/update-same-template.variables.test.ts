/// <reference types="vite/client" />
import { updatePlacedFunction } from './__tests__/update-same-template-instance-steps'
import {
	expectNothingOffered,
	updateFromSameFile,
} from './__tests__/update-same-template-test-steps'

import { describe, expect, it } from 'vitest'

/** The fixtures of this file, whole documents read as they are. */
const FIXTURES: Readonly<Record<string, string>> = import.meta.glob<string>(
	'./fixtures/same-template/*.xml',
	{ query: '?raw', import: 'default', eager: true },
)

function fixture(name: string): string {
	const xml = FIXTURES[`./fixtures/same-template/${name}.xml`]
	if (xml === undefined) throw new Error(`no fixture ${name}`)
	return xml
}

type Variables = 'clean' | 'redundant' | 'other'

const WORDS: Record<Variables, string> = {
	clean: 'naming-no-logical-node',
	redundant: 'repeating-the-uuid-of-their-logical-node',
	other: 'repeating-the-uuid-of-another-logical-node',
}

/** A template whose variables are `variables`, and the project holding the function placed from it. */
function pair(params: { template: Variables; project: Variables }) {
	return {
		sourceXml: fixture(`a-function-template-whose-variables-${WORDS[params.template]}`),
		targetXml: fixture(
			`a-project-with-variables-${WORDS[params.project]}-placed-from-a-template-with-variables-${WORDS[params.template]}`,
		),
	}
}

describe('update from the same template - behaviour variables repeating their logical node', () => {
	it('an input and an output repeating the uuid of their logical node in the template and in the project → nothing offered', async () => {
		const update = await updatePlacedFunction(pair({ template: 'redundant', project: 'redundant' }))
		expectNothingOffered(update)
	})

	it('the repeated uuid in the template only, or in the project only → nothing offered', async () => {
		const inTemplate = await updatePlacedFunction(pair({ template: 'redundant', project: 'clean' }))
		expectNothingOffered(inTemplate)
		const inProject = await updatePlacedFunction(pair({ template: 'clean', project: 'redundant' }))
		expectNothingOffered(inProject)
	})

	it('the uuid of another logical node on one side only → a difference: the variables added and target-only, the default apply refused, nothing written', async () => {
		const inTemplate = await updatePlacedFunction(pair({ template: 'other', project: 'clean' }))
		const inProject = await updatePlacedFunction(pair({ template: 'clean', project: 'other' }))
		for (const update of [inTemplate, inProject]) {
			expect({
				groups: [...update.groups].sort(),
				operations: update.operations,
				errorCode: update.errorCode,
				unchanged: update.after === update.before,
			}).toEqual({
				groups: [
					'added InputVar',
					'added OutputVar',
					'target-only InputVar',
					'target-only OutputVar',
				],
				operations: 0,
				// the default apply is refused: the template's variable and the project's share their name
				errorCode: 'SCL1010',
				unchanged: true,
			})
		}
	})

	it('the uuid of another logical node in the template, the uuid of their own logical node in the project → a difference: the variables added and target-only, the default apply refused, nothing written', async () => {
		const update = await updatePlacedFunction(pair({ template: 'other', project: 'redundant' }))
		expect({
			groups: [...update.groups].sort(),
			operations: update.operations,
			errorCode: update.errorCode,
			unchanged: update.after === update.before,
		}).toEqual({
			groups: [
				'added InputVar',
				'added OutputVar',
				'target-only InputVar',
				'target-only OutputVar',
			],
			operations: 0,
			errorCode: 'SCL1010',
			unchanged: true,
		})
	})

	it('the uuid of another logical node in the template and in the project → the same variables, nothing offered', async () => {
		const update = await updatePlacedFunction(pair({ template: 'other', project: 'other' }))
		expectNothingOffered(update)
	})

	it('a function holding placeholders and variables repeating their logical node, updated from its own file → nothing offered', async () => {
		const update = await updateFromSameFile({
			unit: { verb: 'fsd', unitId: 'function', anchorId: 'bay' },
			sourceXml: fixture(
				'a-function-holding-placeholders-and-variables-repeating-their-logical-node',
			),
			targetXml: fixture('a-project-holding-one-empty-bay'),
		})
		expectNothingOffered(update)
	})
})
