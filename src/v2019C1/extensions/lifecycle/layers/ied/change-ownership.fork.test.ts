import fork1Xml from '../../integration/ied/fixtures/isd-bcu1-version-1.xml?raw'
import forkBusXml from '../../integration/ied/fixtures/isd-bcu1-version-2-connection-on-bus-b.xml?raw'
import { forkReport, listGroups, sorted } from './change-ownership.test-helpers'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { ForkCase } from './change-ownership.test-cases.types'
import type { SclTest } from '@/v2019C1/test'

// A fork of another version of an open IED file: its Communication is the file's own, the system tool's.
describe('query.lifecycle.report - who owns the changes of a fork of an open IED file', () => {
	const testCases: SclTest.TestCases<ForkCase> = {
		'the connection moved to another subnetwork, an ICD → the subnetwork and the connection dropped system-tool, communication':
			{
				// version 2 moves the only connection of BCU1 from StationBus to Bus_B
				sourceXml: forkBusXml,
				targetXml: fork1Xml,
				sourceIed: 'BCU1',
				expected: [
					'added SubNetwork: system-tool ! communication',
					'target-only ConnectedAP: system-tool ! communication',
				],
			},
	}

	async function act({ project, testCase }: SclTest.ActParams<ForkCase>): Promise<void> {
		const report = await forkReport({ project, testCase })
		expect(listGroups({ report })).toEqual(sorted(testCase.expected))
	}

	runSclTestCases.withoutExport({ testCases, act })
})
