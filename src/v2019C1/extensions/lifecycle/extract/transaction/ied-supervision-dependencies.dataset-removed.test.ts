/// <reference types="vite/client" />

import supervisionSeveralFcdasInOneDataSetXml from './fixtures/supervision-fcdas-several-in-one-dataset.xml?raw'
import supervisionLastLgosOfPlainDataSetXml from './fixtures/supervision-last-lgos-fcda-of-a-plain-dataset.xml?raw'
import supervisionLastLsvsWithPayloadXml from './fixtures/supervision-last-lsvs-fcda-of-a-dataset-with-payload.xml?raw'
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

// A supervision FCDA found by its uuid was the last ordinary one of its dataset: the dataset goes, its consumers kept
// and unlinked.
describe('extract IED supervision dependencies', () => {
	describe('FCDA found by its uuid', () => {
		const testCases: SclTest.TestCases<SupervisionDependencyTestCase> = {
			'last LGOS FCDA of a plain dataset → dataset pruned, consumers kept and unlinked': {
				sourceXml: supervisionLastLgosOfPlainDataSetXml,
				targetXml: EMPTY_TARGET,
				expectedDatSet: undefined,
				nativeFcdas: 1,
				nativeDataSets: 1,
				controlsPerTag: 2,
				expectedConfRev: '10017',
				expectedQueries: KEPT_QUERIES,
				unexpectedQueries: LEFT_OUT_QUERIES,
			},
			'last LSVS FCDA of a dataset with payload → whole zero-FCDA dataset removed with its payload':
				{
					sourceXml: supervisionLastLsvsWithPayloadXml,
					targetXml: EMPTY_TARGET,
					expectedDatSet: undefined,
					nativeFcdas: 1,
					nativeDataSets: 1,
					controlsPerTag: 2,
					expectedConfRev: '10017',
					expectedQueries: KEPT_QUERIES,
					unexpectedQueries: [
						...LEFT_OUT_QUERIES,
						'//*[text()[contains(., "affected dataset text")]]',
						'//*[text()[contains(., "opaque data")]]',
					],
				},
			'several supervision FCDAs in one dataset → each removed, consumers unlinked and incremented once':
				{
					sourceXml: supervisionSeveralFcdasInOneDataSetXml,
					targetXml: EMPTY_TARGET,
					expectedDatSet: undefined,
					nativeFcdas: 1,
					nativeDataSets: 1,
					controlsPerTag: 2,
					expectedConfRev: '10017',
					expectedQueries: KEPT_QUERIES,
					unexpectedQueries: LEFT_OUT_QUERIES,
				},
		}

		runSclTestCases.withExport({ testCases, act: extractFromImportedSource })
	})
})
