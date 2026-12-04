/// <reference types="vite/client" />

import supervisionLgosInMixedDataSetXml from './fixtures/supervision-lgos-fcda-in-a-mixed-dataset-with-payload.xml?raw'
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

// A supervision FCDA found by its uuid leaves a dataset that still holds ordinary FCDAs: only the FCDA goes.
describe('extract IED supervision dependencies', () => {
	describe('FCDA found by its uuid', () => {
		const testCases: SclTest.TestCases<SupervisionDependencyTestCase> = {
			'LGOS FCDA in a mixed dataset with payload → FCDA removed, payload and four consumers kept': {
				sourceXml: supervisionLgosInMixedDataSetXml,
				targetXml: EMPTY_TARGET,
				expectedDatSet: 'Events',
				nativeFcdas: 2,
				nativeDataSets: 2,
				controlsPerTag: 2,
				expectedConfRev: '10017',
				expectedQueries: [
					...KEPT_QUERIES,
					'//default:DataSet[@name="Events"]/default:Text[contains(., "affected dataset text")]',
					'//default:DataSet[@name="Events"]/default:Private[@type="vendor.dataset"]/*[local-name()="Payload"][contains(., "opaque data")]',
				],
				unexpectedQueries: LEFT_OUT_QUERIES,
			},
		}

		runSclTestCases.withExport({ testCases, act: extractFromImportedSource })
	})
})
