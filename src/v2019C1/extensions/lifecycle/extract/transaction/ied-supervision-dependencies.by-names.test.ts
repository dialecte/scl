/// <reference types="vite/client" />

import supervisionHomonymsInAnotherLDeviceXml from './fixtures/supervision-homonyms-in-another-ldevice-and-in-vendor-content.xml?raw'
import supervisionLsvsNamedByTupleXml from './fixtures/supervision-lsvs-fcda-named-by-its-tuple-in-a-mixed-dataset.xml?raw'
import { extractAndExpect } from './ied-supervision-dependencies-test-steps'
import {
	EMPTY_TARGET,
	KEPT_QUERIES,
	LEFT_OUT_QUERIES,
	SUPERVISION_REF,
} from './ied-supervision-dependencies-test-steps.constants'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { SupervisionDependencyTestCase } from './ied-supervision-dependencies-test-steps.types'
import type { SclTest } from '@/v2019C1/test'

// A supervision FCDA its uuid no longer names, found by its names.
describe('extract IED supervision dependencies', () => {
	describe('FCDA found by its names, its uuid absent', () => {
		const testCases: SclTest.TestCases<SupervisionDependencyTestCase> = {
			'LSVS FCDA named by its complete tuple in a mixed dataset → resolved and removed': {
				sourceXml: supervisionLsvsNamedByTupleXml,
				targetXml: EMPTY_TARGET,
				expectedDatSet: 'Events',
				nativeFcdas: 2,
				nativeDataSets: 2,
				controlsPerTag: 2,
				expectedConfRev: '10017',
				expectedQueries: KEPT_QUERIES,
				unexpectedQueries: LEFT_OUT_QUERIES,
			},
			'homonyms in another LDevice and in vendor content → own LDevice tuple only, homonyms and their consumers unchanged':
				{
					sourceXml: supervisionHomonymsInAnotherLDeviceXml,
					targetXml: EMPTY_TARGET,
					expectedDatSet: 'Events',
					nativeFcdas: 3,
					nativeDataSets: 3,
					controlsPerTag: 3,
					expectedConfRev: '10017',
					expectedQueries: KEPT_QUERIES,
					unexpectedQueries: LEFT_OUT_QUERIES,
				},
		}

		async function act(
			params: SclTest.ActParams<SupervisionDependencyTestCase>,
		): Promise<SclTest.ActResult> {
			const actualSource = params.source
			// the import fills the uuid from the names: only a write can take it away
			await actualSource.transaction(async function clearImportedTwin(tx) {
				await tx.update(SUPERVISION_REF, { attributes: { lnUuid: undefined } })
			})
			const uuid = await actualSource.query.getAttribute(SUPERVISION_REF, {
				name: 'lnUuid',
				fullObject: true,
			})
			expect(uuid).toBeUndefined()
			return extractAndExpect({ act: params, actualSource })
		}

		runSclTestCases.withExport({ testCases, act })
	})
})
