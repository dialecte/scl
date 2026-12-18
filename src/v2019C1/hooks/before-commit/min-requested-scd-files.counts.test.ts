import { stampOf, unstampedOf } from './__tests__/min-requested-scd-files.helpers'
import breakers from './fixtures/breakers-and-a-subscriber-listing-no-scd.xml?raw'

import { describe } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

// IED7 publishes to IED8 (breakers-and-a-subscriber-listing-no-scd.xml); an entry of IED7's data set and an input of
// IED8 name an XCBR3 that is not there. What a write changes is what counts: an LDevice renamed and back changes nothing,
// a uuid the commit fills in beside unchanged names changes no address, and a physical connection is no configuration.
describe('tx - what counts as a configuration change of an IED a commit step reaches', () => {
	type TestCase = SclTest.BaseXmlTestCase & {
		write: (tx: Scl.Transaction) => Promise<void>
	}

	const testCases: SclTest.TestCases<TestCase> = {
		'an LDevice of the publisher renamed and renamed back in one transaction: neither IED stamped':
			{
				sourceXml: breakers,
				write: async (tx) => {
					await tx.update({ tagName: 'LDevice', id: 'ld7' }, { attributes: { inst: 'LDX' } })
					await tx.update({ tagName: 'LDevice', id: 'ld7' }, { attributes: { inst: 'LD1' } })
				},
				expectedQueries: [unstampedOf('IED7'), unstampedOf('IED8')],
			},
		'a logical node created that completes the names of an entry and an input: their uuid filled in, neither IED stamped':
			{
				sourceXml: breakers,
				write: async (tx) => {
					await tx.any.addChild({ tagName: 'LDevice', id: 'ld7' } as Scl.Ref<Scl.ElementsOf>, {
						tagName: 'LN',
						attributes: { lnClass: 'XCBR', inst: '3', lnType: 'XCBR_T', uuid: 'xcbr3' },
					})
				},
				expectedQueries: [
					'//default:FCDA[@lnInst="3"][@lnUuid="xcbr3"]',
					'//default:ExtRef[@lnInst="3"][@lnUuid="xcbr3"]',
					unstampedOf('IED7'),
					unstampedOf('IED8'),
				],
			},
		'a caller writing only the uuid of an input: its IED stamped by the hook as before': {
			sourceXml: breakers,
			write: async (tx) => {
				await tx.update({ tagName: 'ExtRef', id: 'xr3' }, { attributes: { lnUuid: 'xcbr2' } })
			},
			expectedQueries: [stampOf('IED8')],
		},
		'a connection parameter added under a physical connection: neither IED stamped': {
			sourceXml: breakers,
			write: async (tx) => {
				await tx.any.addChild({ tagName: 'PhysConn', id: 'physconn7' } as Scl.Ref<Scl.ElementsOf>, {
					tagName: 'P',
					attributes: { type: 'Cable' },
					value: 'Cat6',
				})
			},
			expectedQueries: [unstampedOf('IED7'), unstampedOf('IED8')],
		},
		'a connection parameter of a physical connection edited: neither IED stamped': {
			sourceXml: breakers,
			write: async (tx) => {
				await tx.any.update({ tagName: 'P', id: 'plug7' } as Scl.Ref<Scl.ElementsOf>, {
					attributes: { type: 'Cable' },
				})
			},
			expectedQueries: [unstampedOf('IED7'), unstampedOf('IED8')],
		},
		'a connection parameter deleted under a physical connection: neither IED stamped': {
			sourceXml: breakers,
			write: async (tx) => {
				await tx.any.delete({ tagName: 'P', id: 'plug7' } as Scl.Ref<Scl.ElementsOf>)
			},
			expectedQueries: [unstampedOf('IED7'), unstampedOf('IED8')],
		},
		'a physical connection deleted: neither IED stamped': {
			sourceXml: breakers,
			write: async (tx) => {
				await tx.any.delete({ tagName: 'PhysConn', id: 'physconn7' } as Scl.Ref<Scl.ElementsOf>)
			},
			expectedQueries: [unstampedOf('IED7'), unstampedOf('IED8')],
		},
	}

	async function act({
		testCase,
		source,
	}: SclTest.ActParams<TestCase>): Promise<SclTest.ActResult> {
		await source.transaction(testCase.write)
		return { assertOn: 'source' }
	}

	runSclTestCases.withExport({ testCases, act })
})
