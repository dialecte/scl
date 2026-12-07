import { expectDataflowRefusal, refusalOf } from './__tests__/received-dataflow-ieds-test-steps'
import aReceivedDataflowIed from './fixtures/a-received-dataflow-ied.xml?raw'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type {
	RefusedTestCase,
	WriteTestCase,
} from './__tests__/received-dataflow-ieds-test-steps.types'
import type { SclTest } from '@/v2019C1/test'

const FIXTURE = { sourceXml: aReceivedDataflowIed }

// a-received-dataflow-ied.xml: X holds the dataflow right and belongs to the project "exporter"; this project is
// "importer" (S and Y are its IEDs, F and the absent Z the other project's). A registration or an input of X renamed
// commits only when it named an IED of this project and still does.
describe('commit - a registration or an input of a received dataflow IED renamed between the projects is refused', () => {
	const testCases: SclTest.TestCases<RefusedTestCase> = {
		"gcb-own's subscriber S renamed F (from this project to the other) → refused on the IEDName": {
			...FIXTURE,
			write: async (tx) => {
				await tx.update({ tagName: 'IEDName', id: 'iedname-own-s' }, { value: 'F' })
			},
			reason: 'not-a-dataflow-action',
			record: { tagName: 'IEDName', id: 'iedname-own-s' },
			expectedQueries: ['//default:GSEControl[@name="gcb-own"]/default:IEDName[.="S"]'],
		},
		"gcb-mixed's subscriber F renamed Y (from the other project to this one) → refused on the IEDName":
			{
				...FIXTURE,
				write: async (tx) => {
					await tx.update({ tagName: 'IEDName', id: 'iedname-mixed-f' }, { value: 'Y' })
				},
				reason: 'not-a-dataflow-action',
				record: { tagName: 'IEDName', id: 'iedname-mixed-f' },
				expectedQueries: ['//default:GSEControl[@name="gcb-mixed"]/default:IEDName[.="F"]'],
			},
		"rcb-ghost's client Z renamed S (from the other project to this one) → refused on the ClientLN":
			{
				...FIXTURE,
				write: async (tx) => {
					await tx.update(
						{ tagName: 'ClientLN', id: 'client-ghost-z' },
						{ attributes: { iedName: 'S' } },
					)
				},
				reason: 'not-a-dataflow-action',
				record: { tagName: 'ClientLN', id: 'client-ghost-z' },
				expectedQueries: ['//default:ClientLN[@iedName="Z"]'],
			},
		"the input ext-s rebound from S to F (the other project's) → refused on the input, its source not this project's":
			{
				...FIXTURE,
				write: async (tx) => {
					await tx.update({ tagName: 'ExtRef', id: 'ext-s' }, { attributes: { iedName: 'F' } })
				},
				reason: 'source-of-other-project',
				record: { tagName: 'ExtRef', id: 'ext-s' },
				expectedQueries: ['//default:ExtRef[@intAddr="in0"][@iedName="S"]'],
			},
	}

	runSclTestCases.withExport<RefusedTestCase>({ testCases, act: expectDataflowRefusal })
})

// The same fixture: a registration or an input of X renamed from one IED of this project to another commits.
describe('commit - a registration or an input of a received dataflow IED renamed within this project is written', () => {
	const testCases: SclTest.TestCases<WriteTestCase> = {
		"gcb-own's subscriber S renamed Y, its access point uuid cleared (both this project's) → committed":
			{
				...FIXTURE,
				write: async (tx) => {
					await tx.update(
						{ tagName: 'IEDName', id: 'iedname-own-s' },
						{ value: 'Y', attributes: { apUuid: '' } },
					)
				},
				expectedQueries: ['//default:GSEControl[@name="gcb-own"]/default:IEDName[.="Y"]'],
			},
		"rcb-own's client S's IHMI1 moved to Y's PTOC1 (both this project's) → committed": {
			...FIXTURE,
			write: async (tx) => {
				await tx.update(
					{ tagName: 'ClientLN', id: 'client-own-s' },
					{ attributes: { iedName: 'Y', lnClass: 'PTOC', lnUuid: '' } },
				)
			},
			expectedQueries: ['//default:RptEnabled/default:ClientLN[@iedName="Y"][@lnClass="PTOC"]'],
		},
		'the input ext-s unbound, its source cleared → committed': {
			...FIXTURE,
			write: async (tx) => {
				await tx.update(
					{ tagName: 'ExtRef', id: 'ext-s' },
					{
						attributes: {
							iedName: '',
							ldInst: '',
							prefix: '',
							lnClass: '',
							lnInst: '',
							doName: '',
							daName: '',
							lnUuid: '',
						},
					},
				)
			},
			expectedQueries: ['//default:IED[@name="X"]//default:ExtRef[@intAddr="in0"][not(@iedName)]'],
		},
		"the input ext-s rebound from S's IHMI1 to Y's PTOC1 (both this project's) → committed": {
			...FIXTURE,
			write: async (tx) => {
				await tx.update(
					{ tagName: 'ExtRef', id: 'ext-s' },
					{ attributes: { iedName: 'Y', lnClass: 'PTOC', lnUuid: '' } },
				)
			},
			expectedQueries: ['//default:ExtRef[@intAddr="in0"][@iedName="Y"][@lnClass="PTOC"]'],
		},
	}

	runSclTestCases.withExport<WriteTestCase>({
		testCases,
		act: async ({ source, testCase }) => {
			const refused = await refusalOf({ source, write: testCase.write })
			expect(refused).toBeUndefined()
			return { assertOn: 'source' }
		},
	})
})
