import revised from '../../integration/ied/fixtures/isd-template-of-a-bay-controller-revised.xml?raw'
import projectSouth from '../../integration/ied/fixtures/project-south-with-relay-r1-and-bay-q01-to-place-into.xml?raw'
import { iedNamed, ownedIn } from './change-ownership.test-helpers'

import { describe, expect } from 'vitest'

import {
	importSource,
	projectRoot,
} from '@/v2019C1/extensions/lifecycle/apply/ied-placement-test-steps'
import { runSclTestCases } from '@/v2019C1/test'

import type { SclTest } from '@/v2019C1/test'

type FirstPlacementCase = SclTest.BaseXmlTestCase

// Nothing is configured yet in a first placement: no group and no node carries an ownership.
describe('query.lifecycle.report - the first placement of an IED', () => {
	const testCases: SclTest.TestCases<FirstPlacementCase> = {
		'an IED placed for the first time → no group and no node carries an ownership': {
			// the revision's IED is placed into a project holding none of its template
			sourceXml: revised,
			targetXml: projectSouth,
		},
	}

	async function act({ project, target }: SclTest.ActParams<FirstPlacementCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const sourceQuery = await importSource({
			project,
			xml: revised,
			fileName: 'BCU_Template.isd',
		})
		const ref = await iedNamed({ query: sourceQuery, name: 'SPECIFICATION' })
		const anchor = await projectRoot(target.query)
		const report = await target.query.lifecycle.report({ verb: 'ied', sourceQuery, ref, anchor })
		const groups = report.instances.flatMap((instance) => instance.groups)
		expect(groups.length).toBeGreaterThan(0)
		const owned = ownedIn({ report })
		expect(owned).toEqual([])
	}

	runSclTestCases.withoutExport({ testCases, act })
})
