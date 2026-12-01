import { runUnsubscribeCases } from './__tests__/unsubscribe-cases'
import unsubscribeCleanupControlTypes from './fixtures/unsubscribe/unsubscribe-cleanup-control-types.xml?raw'
import unsubscribeCleanupDataSetServices from './fixtures/unsubscribe/unsubscribe-cleanup-data-set-services.xml?raw'
import unsubscribeCleanupOwner from './fixtures/unsubscribe/unsubscribe-cleanup-owner.xml?raw'
import unsubscribeCleanupRights from './fixtures/unsubscribe/unsubscribe-cleanup-rights.xml?raw'
import unsubscribeCleanupSettings from './fixtures/unsubscribe/unsubscribe-cleanup-settings.xml?raw'
import unsubscribeCleanup from './fixtures/unsubscribe/unsubscribe-cleanup.xml?raw'

import { describe } from 'vitest'

import type { UnsubscribeTestCase } from './__tests__/unsubscribe-cases'
import type { SclTest } from '@/v2019C1/test'

describe('unsubscribe - unused-data cleanup', () => {
	const testCases: SclTest.TestCases<UnsubscribeTestCase> = {
		'with cleanup unused-data → unread FCDAs and then empty data sets and control blocks go, while remaining readers keep them':
			{
				sourceXml: unsubscribeCleanup,
				extRefs: ['ext-shared-general', 'ext-unused-general', 'ext-unused-q'],
				withCompanions: false,
				cleanup: 'unused-data',
				result: {
					unbound: ['ext-shared-general', 'ext-unused-general', 'ext-unused-q'],
					registrations: [
						{ element: 'registration-shared-s', effect: 'deleted' },
						{ element: 'registration-unused-s', effect: 'deleted' },
					],
					kept: [
						{ element: 'fcda-shared-general', why: 'used' },
						{ element: 'fcda-shared-q', why: 'used' },
						{ element: 'ds-shared', why: 'used' },
						{ element: 'cb-shared', why: 'used' },
					],
					fcdas: ['fcda-unused-general', 'fcda-unused-q'],
					dataSets: ['ds-unused'],
					controlBlocks: ['cb-unused'],
					confRevs: [],
				},
				expectedQueries: [
					'//default:DataSet[@name="DS-shared"]/default:FCDA[@daName="q"]',
					'//default:GSEControl[@name="g-shared"][@confRev="7"]',
					'//default:ConnectedAP/default:GSE[@cbName="g-shared"]',
				],
				unexpectedQueries: [
					'//default:DataSet[@name="DS-unused"]',
					'//default:GSEControl[@name="g-unused"]',
					'//default:GSE[@cbName="g-unused"]',
				],
			},
	}

	runUnsubscribeCases({ testCases })
})

describe('unsubscribe - unused-data cleanup capabilities', () => {
	const testCases: SclTest.TestCases<UnsubscribeTestCase> = {
		'control-block setting Fix → its data set goes and the block stays fixed': {
			sourceXml: unsubscribeCleanupRights,
			extRefs: ['ext-fixed'],
			cleanup: 'unused-data',
			result: {
				unbound: ['ext-fixed'],
				registrations: [{ element: 'registration-fixed', effect: 'deleted' }],
				kept: [{ element: 'cb-fixed', why: 'fixed' }],
				fcdas: ['fcda-fixed'],
				dataSets: ['ds-fixed'],
				confRevs: [{ controlBlock: 'cb-fixed', from: '1', to: '10001' }],
			},
			expectedQueries: ['//default:GSEControl[@name="g-fixed"][not(@datSet)][@confRev="10001"]'],
			unexpectedQueries: ['//default:DataSet[@name="DS-fixed"]'],
		},
		'data sets cannot be modified → their entry, data set and control block stay': {
			sourceXml: unsubscribeCleanupRights,
			extRefs: ['ext-blocked'],
			cleanup: 'unused-data',
			result: {
				unbound: ['ext-blocked'],
				registrations: [{ element: 'registration-blocked', effect: 'deleted' }],
				kept: [
					{ element: 'fcda-blocked', why: 'not-modifiable' },
					{ element: 'ds-blocked', why: 'not-modifiable' },
					{ element: 'cb-blocked', why: 'used' },
				],
			},
		},
		'publisher engineering right fix → all publisher cleanup stays': {
			sourceXml: unsubscribeCleanupRights,
			extRefs: ['ext-right'],
			cleanup: 'unused-data',
			result: {
				unbound: ['ext-right'],
				kept: [
					{ element: 'registration-right', why: 'eng-right-fix' },
					{ element: 'fcda-right', why: 'eng-right-fix' },
					{ element: 'ds-right', why: 'eng-right-fix' },
					{ element: 'cb-right', why: 'eng-right-fix' },
				],
			},
		},
		'sampled-value capability → its unused publisher data goes, a retained report registration keeps its data':
			{
				sourceXml: unsubscribeCleanupRights,
				extRefs: ['ext-sv', 'ext-report'],
				cleanup: 'unused-data',
				result: {
					unbound: ['ext-sv', 'ext-report'],
					registrations: [{ element: 'registration-sv', effect: 'deleted' }],
					kept: [
						{ element: 'registration-report', why: 'indexed-position' },
						{ element: 'fcda-report', why: 'used' },
						{ element: 'ds-report', why: 'used' },
						{ element: 'cb-report', why: 'used' },
					],
					fcdas: ['fcda-sv'],
					dataSets: ['ds-sv'],
					controlBlocks: ['cb-sv'],
				},
			},
		'a fixed data-set reference → the entry and data set stay while the registration goes': {
			sourceXml: unsubscribeCleanupRights,
			extRefs: ['ext-data-set-fixed'],
			cleanup: 'unused-data',
			result: {
				unbound: ['ext-data-set-fixed'],
				registrations: [{ element: 'registration-data-set-fixed', effect: 'deleted' }],
				kept: [
					{ element: 'fcda-data-set-fixed', why: 'fixed' },
					{ element: 'ds-data-set-fixed', why: 'fixed' },
					{ element: 'cb-data-set-fixed', why: 'fixed' },
				],
			},
		},
		'another control-block setting Fix → its data set goes and the block stays fixed': {
			sourceXml: unsubscribeCleanupSettings,
			extRefs: ['ext-app-fixed'],
			cleanup: 'unused-data',
			result: {
				unbound: ['ext-app-fixed'],
				registrations: [{ element: 'registration-app-fixed', effect: 'deleted' }],
				kept: [{ element: 'cb-app-fixed', why: 'fixed' }],
				fcdas: ['fcda-app-fixed'],
				dataSets: ['ds-app-fixed'],
				confRevs: [{ controlBlock: 'cb-app-fixed', from: '1', to: '10001' }],
			},
			expectedQueries: ['//default:GSEControl[@name="g-app-fixed"]'],
		},
		'control-block name setting absent → it reads Fix and the block stays fixed': {
			sourceXml: unsubscribeCleanupSettings,
			extRefs: ['ext-cb-name-default'],
			cleanup: 'unused-data',
			result: {
				unbound: ['ext-cb-name-default'],
				registrations: [{ element: 'registration-cb-name-default', effect: 'deleted' }],
				kept: [{ element: 'cb-cb-name-default', why: 'fixed' }],
				fcdas: ['fcda-cb-name-default'],
				dataSets: ['ds-cb-name-default'],
				confRevs: [{ controlBlock: 'cb-cb-name-default', from: '1', to: '10001' }],
			},
		},
		'no ConfDataSet → existing data sets may be modified: the entry, data set and control block go':
			{
				sourceXml: unsubscribeCleanupDataSetServices,
				extRefs: ['ext-no-conf-data-set'],
				cleanup: 'unused-data',
				result: {
					unbound: ['ext-no-conf-data-set'],
					registrations: [{ element: 'registration-no-conf-data-set', effect: 'deleted' }],
					fcdas: ['fcda-no-conf-data-set'],
					dataSets: ['ds-no-conf-data-set'],
					controlBlocks: ['cb-no-conf-data-set'],
				},
				unexpectedQueries: ['//default:GSEControl[@name="g-no-conf-data-set"]'],
			},
		'ConfDataSet without modify → modify reads true: the entry, data set and control block go': {
			sourceXml: unsubscribeCleanupDataSetServices,
			extRefs: ['ext-modify-default'],
			cleanup: 'unused-data',
			result: {
				unbound: ['ext-modify-default'],
				registrations: [{ element: 'registration-modify-default', effect: 'deleted' }],
				fcdas: ['fcda-modify-default'],
				dataSets: ['ds-modify-default'],
				controlBlocks: ['cb-modify-default'],
			},
		},
		'data set holding more entries than maxAttributes → its entries, data set and control block stay':
			{
				sourceXml: unsubscribeCleanupDataSetServices,
				extRefs: ['ext-max-attributes'],
				cleanup: 'unused-data',
				result: {
					unbound: ['ext-max-attributes'],
					registrations: [{ element: 'registration-max-attributes', effect: 'deleted' }],
					kept: [
						{ element: 'fcda-max-attributes-general', why: 'not-modifiable' },
						{ element: 'fcda-max-attributes-q', why: 'not-modifiable' },
						{ element: 'ds-max-attributes', why: 'not-modifiable' },
						{ element: 'cb-max-attributes', why: 'used' },
					],
				},
				expectedQueries: ['//default:DataSet[@name="DS-max-attributes"][count(default:FCDA)=2]'],
			},
		'publisher received with dataflow right from another project → its entry, data set and control block stay':
			{
				sourceXml: unsubscribeCleanupOwner,
				extRefs: ['ext-other-project'],
				cleanup: 'unused-data',
				result: {
					unbound: ['ext-other-project'],
					registrations: [{ element: 'registration-other-project', effect: 'deleted' }],
					kept: [
						{ element: 'fcda-other-project', why: 'eng-right-dataflow' },
						{ element: 'ds-other-project', why: 'eng-right-dataflow' },
						{ element: 'cb-other-project', why: 'eng-right-dataflow' },
					],
				},
				expectedQueries: [
					'//default:GSEControl[@name="g-other-project"][@datSet="DS-other-project"]',
				],
			},
		'publisher with dataflow right owned by this project → its entry, data set and control block stay':
			{
				sourceXml: unsubscribeCleanupOwner,
				extRefs: ['ext-own-dataflow'],
				cleanup: 'unused-data',
				result: {
					unbound: ['ext-own-dataflow'],
					registrations: [{ element: 'registration-own-dataflow', effect: 'deleted' }],
					kept: [
						{ element: 'fcda-own-dataflow', why: 'eng-right-dataflow' },
						{ element: 'ds-own-dataflow', why: 'eng-right-dataflow' },
						{ element: 'cb-own-dataflow', why: 'eng-right-dataflow' },
					],
				},
			},
		'publisher with dataflow right and no owner → its entry, data set and control block stay': {
			sourceXml: unsubscribeCleanupOwner,
			extRefs: ['ext-no-owner'],
			cleanup: 'unused-data',
			result: {
				unbound: ['ext-no-owner'],
				registrations: [{ element: 'registration-no-owner', effect: 'deleted' }],
				kept: [
					{ element: 'fcda-no-owner', why: 'eng-right-dataflow' },
					{ element: 'ds-no-owner', why: 'eng-right-dataflow' },
					{ element: 'cb-no-owner', why: 'eng-right-dataflow' },
				],
			},
			expectedQueries: ['//default:GSEControl[@name="g-no-owner"][@datSet="DS-no-owner"]'],
		},
		'dataLabel absent → GOOSE goes but GSSE stays fixed': {
			sourceXml: unsubscribeCleanupControlTypes,
			extRefs: ['ext-goose', 'ext-gsse'],
			cleanup: 'unused-data',
			result: {
				unbound: ['ext-goose', 'ext-gsse'],
				kept: [{ element: 'cb-gsse', why: 'fixed' }],
				fcdas: ['fcda-goose', 'fcda-gsse'],
				dataSets: ['ds-goose', 'ds-gsse'],
				controlBlocks: ['cb-goose'],
				confRevs: [{ controlBlock: 'cb-gsse', from: '1', to: '10001' }],
			},
			expectedQueries: ['//default:GSEControl[@name="g-gsse"][not(@datSet)]'],
			unexpectedQueries: ['//default:GSEControl[@name="g-goose"]'],
		},
		'dataLabel explicitly Fix on GOOSE → the unused block goes': {
			sourceXml: unsubscribeCleanupControlTypes,
			extRefs: ['ext-goose-explicit'],
			cleanup: 'unused-data',
			result: {
				unbound: ['ext-goose-explicit'],
				fcdas: ['fcda-goose-explicit'],
				dataSets: ['ds-goose-explicit'],
				controlBlocks: ['cb-goose-explicit'],
			},
			unexpectedQueries: ['//default:GSEControl[@name="g-goose-explicit"]'],
		},
		'fixed report buffer mode → the other buffer type stays while the matching type goes': {
			sourceXml: unsubscribeCleanupControlTypes,
			extRefs: ['ext-report-other', 'ext-report-matching'],
			cleanup: 'unused-data',
			result: {
				unbound: ['ext-report-other', 'ext-report-matching'],
				kept: [{ element: 'cb-report-other', why: 'not-modifiable' }],
				fcdas: ['fcda-report-other', 'fcda-report-matching'],
				dataSets: ['ds-report-other', 'ds-report-matching'],
				controlBlocks: ['cb-report-matching'],
				confRevs: [{ controlBlock: 'cb-report-other', from: '1', to: '10001' }],
			},
			expectedQueries: ['//default:ReportControl[@name="report-other"][not(@datSet)]'],
			unexpectedQueries: ['//default:ReportControl[@name="report-matching"]'],
		},
		'fixed sampled-value delivery → the other delivery type stays while the matching type goes': {
			sourceXml: unsubscribeCleanupControlTypes,
			extRefs: ['ext-sv-other', 'ext-sv-matching'],
			cleanup: 'unused-data',
			result: {
				unbound: ['ext-sv-other', 'ext-sv-matching'],
				kept: [{ element: 'cb-sv-other', why: 'not-modifiable' }],
				fcdas: ['fcda-sv-other', 'fcda-sv-matching'],
				dataSets: ['ds-sv-other', 'ds-sv-matching'],
				controlBlocks: ['cb-sv-matching'],
				confRevs: [{ controlBlock: 'cb-sv-other', from: '1', to: '10001' }],
			},
			expectedQueries: ['//default:SampledValueControl[@name="sv-other"][not(@datSet)]'],
			unexpectedQueries: ['//default:SampledValueControl[@name="sv-matching"]'],
		},
		'configurable delivery and buffer modes or both by default → unused blocks go': {
			sourceXml: unsubscribeCleanupControlTypes,
			extRefs: ['ext-report-configurable', 'ext-sv-configurable', 'ext-report-both'],
			cleanup: 'unused-data',
			result: {
				unbound: ['ext-report-configurable', 'ext-sv-configurable', 'ext-report-both'],
				fcdas: ['fcda-report-configurable', 'fcda-sv-configurable', 'fcda-report-both'],
				dataSets: ['ds-report-configurable', 'ds-sv-configurable', 'ds-report-both'],
				controlBlocks: ['cb-report-configurable', 'cb-sv-configurable', 'cb-report-both'],
			},
			unexpectedQueries: [
				'//default:ReportControl[@name="report-configurable" or @name="report-both"]',
				'//default:SampledValueControl[@name="sv-configurable"]',
			],
		},
	}

	runUnsubscribeCases({ testCases })
})
