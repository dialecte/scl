import projectWith21Categories from '../../update/transaction/fixtures/category-links/a-project-holding-21-categories-and-6-voltage-levels.xml?raw'
import tplWith21Categories from '../../update/transaction/fixtures/category-links/a-template-application-linking-one-of-21-categories-classifying-its-function.xml?raw'
import { report } from '../report'

import { describe, expect, it } from 'vitest'

import { createSclTestProject } from '@/v2019C1/test'
import { countDocumentQueryReads } from '@/v2019C1/test/count-query-reads'

// The reads of the report of an application update, 21 categories classifying the application's function, for 1, 3 and 6
// instances: `template` counts the calls made on the template's query, `project` those on the project's, both through
// the query and its `any`. Each instance reads the categories of the project and of the template it pairs.
describe('query.lifecycle.report - the reads the links of an application make, 21 categories', () => {
	for (const { instances, expected } of [
		{ instances: 1, expected: { template: 493, project: 519 } },
		{ instances: 3, expected: { template: 1251, project: 2266 } },
		{ instances: 6, expected: { template: 2388, project: 6055 } },
	]) {
		it(`${instances} instance${instances === 1 ? '' : 's'} → ${expected.template} calls on the template and ${expected.project} on the project`, async () => {
			const { source, target } = await createSclTestProject({
				sourceXml: tplWith21Categories,
				targetXml: projectWith21Categories,
				allowIncoherentReferences: 'a link names the category the case leaves out',
			})
			if (!target) throw new Error('target required')
			const levels = ['level', 'level-2', 'level-3', 'level-4', 'level-5', 'level-6']
			for (const level of levels.slice(0, instances)) {
				const placement = {
					verb: 'asd',
					sourceQuery: source.document.query,
					ref: { tagName: 'Application', id: 'application' },
					anchor: { tagName: 'VoltageLevel', id: level },
				} as const
				const placed = await target.document.query.lifecycle.report({
					...placement,
					scenario: 'instantiate',
				})
				await target.document.transaction(async function place(tx) {
					await tx.lifecycle.apply({
						...placement,
						scenario: 'instantiate',
						report: placed,
						resolution: { decisions: new Map() },
					})
				})
			}
			const sourceReads = countDocumentQueryReads(source.document.query)
			const targetReads = countDocumentQueryReads(target.document.query)
			await report(targetReads.query, {
				verb: 'asd',
				sourceQuery: sourceReads.query,
				ref: { tagName: 'Application', id: 'application' },
				anchor: { tagName: 'Substation', id: 'substation' },
				scenario: 'template',
			})
			expect({
				template: sourceReads.calls().length,
				project: targetReads.calls().length,
			}).toEqual(expected)
		})
	}
})
