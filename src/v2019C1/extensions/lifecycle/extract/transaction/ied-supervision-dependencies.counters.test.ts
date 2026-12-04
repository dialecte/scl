/// <reference types="vite/client" />

import supervisionCounterAtHighestGrowableValueXml from './fixtures/supervision-consumer-counter-at-the-highest-value-that-can-grow.xml?raw'
import supervisionOmittedLnOverflowingCountersXml from './fixtures/supervision-ln-omitted-holding-consumers-with-overflowing-counters.xml?raw'
import { extractFromImportedSource } from './ied-supervision-dependencies-test-steps'
import {
	EMPTY_TARGET,
	KEPT_QUERIES,
	LEFT_OUT_QUERIES,
} from './ied-supervision-dependencies-test-steps.constants'

import { describe } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { SupervisionDependencyTestCase } from './ied-supervision-dependencies-test-steps.types'
import type { SclTest } from '@/v2019C1/test'

// The revision counters of the consumers a removed supervision FCDA touches.
describe('extract IED supervision dependencies', () => {
	describe('FCDA found by its uuid', () => {
		const testCases: SclTest.TestCases<SupervisionDependencyTestCase> = {
			'omitted supervision LN holding consumers with overflowing counters → those consumers ignored':
				{
					sourceXml: supervisionOmittedLnOverflowingCountersXml,
					targetXml: EMPTY_TARGET,
					expectedDatSet: 'Events',
					nativeFcdas: 2,
					nativeDataSets: 2,
					controlsPerTag: 2,
					expectedConfRev: '10017',
					expectedQueries: KEPT_QUERIES,
					unexpectedQueries: LEFT_OUT_QUERIES,
				},
			'affected counter at the highest value that can still grow → becomes the uint32 maximum': {
				sourceXml: supervisionCounterAtHighestGrowableValueXml,
				targetXml: EMPTY_TARGET,
				expectedDatSet: 'Events',
				nativeFcdas: 2,
				nativeDataSets: 2,
				controlsPerTag: 2,
				expectedConfRev: '4294967295',
				expectedQueries: KEPT_QUERIES,
				unexpectedQueries: LEFT_OUT_QUERIES,
			},
		}

		runSclTestCases.withExport({ testCases, act: extractFromImportedSource })
	})
})
