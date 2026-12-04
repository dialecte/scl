/// <reference types="vite/client" />

import supervisionCounterAtHighestGrowableValueXml from './fixtures/supervision-consumer-counter-at-the-highest-value-that-can-grow.xml?raw'
import supervisionSeveralFcdasInOneDataSetXml from './fixtures/supervision-fcdas-several-in-one-dataset.xml?raw'
import supervisionHomonymsInAnotherLDeviceXml from './fixtures/supervision-homonyms-in-another-ldevice-and-in-vendor-content.xml?raw'
import supervisionLastLgosOfPlainDataSetXml from './fixtures/supervision-last-lgos-fcda-of-a-plain-dataset.xml?raw'
import supervisionLastLsvsWithPayloadXml from './fixtures/supervision-last-lsvs-fcda-of-a-dataset-with-payload.xml?raw'
import supervisionLgosInMixedDataSetXml from './fixtures/supervision-lgos-fcda-in-a-mixed-dataset-with-payload.xml?raw'
import supervisionOmittedLnOverflowingCountersXml from './fixtures/supervision-ln-omitted-holding-consumers-with-overflowing-counters.xml?raw'
import supervisionLsvsNamedByTupleXml from './fixtures/supervision-lsvs-fcda-named-by-its-tuple-in-a-mixed-dataset.xml?raw'
import {
	extractAndExpect,
	extractFromImportedSource,
} from './ied-supervision-dependencies-test-steps'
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
