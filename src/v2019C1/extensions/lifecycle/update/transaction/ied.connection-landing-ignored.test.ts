import { ignoredLandings, reportOfTheUpdate, sourceChoices } from './connection-landings-test-steps'
import icdVersion2GainingAGse from './fixtures/icd-p1-version-2-keeping-the-uuids-ap1-gaining-a-gse-for-gcb1.xml?raw'
import projectConnectedUnderDefaultSubnet from './fixtures/project-west-with-bay1-p1-connected-under-default-subnet.xml?raw'
import projectConnectedUnderW1 from './fixtures/project-west-with-bay1-p1-under-w1-and-bay3-p1-under-default-subnet.xml?raw'

import { describe, expect } from 'vitest'

import { importSource } from '@/v2019C1/extensions/lifecycle/apply/ied-placement-test-steps'
import { runSclTestCases } from '@/v2019C1/test'

import type { LandingChoices } from './connection-landings-test-steps.types'
import type { SclTest } from '@/v2019C1/test'

type IgnoredCase = SclTest.BaseXmlTestCase & {
	choices: LandingChoices
	/** The `connection-landing-ignored` warnings the report tells (see `ignoredLandings`). */
	expectedIgnored: string[]
}

// A landing or a left-out naming the connection of an access point the IED already connects changes nothing, and the
// report says so, once for each such connection.
describe('tx.lifecycle.report - a landing or a left-out naming a connection the IED already holds', () => {
	const testCases: SclTest.TestCases<IgnoredCase> = {
		// BAY1_P1's AP1 is connected under W1; version 2 gains a GSE in that connection
		'AP1 connected under W1, AP1 landed on Default_Subnet → one warning, option landing, naming the project connection and the source one':
			{
				sourceXml: icdVersion2GainingAGse,
				targetXml: projectConnectedUnderW1,
				choices: { landedOn: { AP1: 'Default_Subnet' } },
				expectedIgnored: ['landing (already-connected): AP1 of BAY1_P1, source AP1'],
			},
		// the connection moved from W1 (version 2) to Default_Subnet (the project): landing it where it already sits is ignored too
		'AP1 connected under Default_Subnet, version 2 putting it on W1, AP1 landed on Default_Subnet → one warning, option landing, nothing refused':
			{
				sourceXml: icdVersion2GainingAGse,
				targetXml: projectConnectedUnderDefaultSubnet,
				choices: { landedOn: { AP1: 'Default_Subnet' } },
				expectedIgnored: ['landing (already-connected): AP1 of BAY1_P1, source AP1'],
			},
		'AP1 connected under W1, AP1 left out → one warning, option left-out': {
			sourceXml: icdVersion2GainingAGse,
			targetXml: projectConnectedUnderW1,
			choices: { leftOut: ['AP1'] },
			expectedIgnored: ['left-out (already-connected): AP1 of BAY1_P1, source AP1'],
		},
		'AP1 connected under W1, no landing, nothing left out → no warning': {
			sourceXml: icdVersion2GainingAGse,
			targetXml: projectConnectedUnderW1,
			choices: {},
			expectedIgnored: [],
		},
	}

	async function act(params: SclTest.ActParams<IgnoredCase>): Promise<void> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const sourceQuery = await importSource({ project, xml: testCase.sourceXml, fileName: 'P1.icd' })
		const options = await sourceChoices({
			sourceQuery,
			targetQuery: target.query,
			choices: testCase.choices,
		})
		const report = await reportOfTheUpdate({ target, sourceQuery, options })
		const ignored = await ignoredLandings({ report, sourceQuery, targetQuery: target.query })
		expect(ignored).toEqual(testCase.expectedIgnored)
	}

	runSclTestCases.withoutExport({ testCases, act })
})
