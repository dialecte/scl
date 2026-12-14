import siblingsOfOneTagAndAVendorNamesake from './fixtures/siblings-of-one-tag-and-a-vendor-namesake.xml?raw'
import { createImportAddresses } from './import-uuids'

import { createTestProject } from '@dialecte/core/test'
import { describe, expect, it } from 'vitest'

import { SCL_DIALECTE_CONFIG } from '@/v2019C1/config/dialecte.config'

import type { Config } from '@/v2019C1/config'
import type { AnyRawRecord, BeforeImportRecordParams } from '@dialecte/core'

const SCL = 'http://www.iec.ch/61850/2003/SCL'
const BAY_B1 = `/${SCL}|SCL[0]/${SCL}|Substation[0]/${SCL}|VoltageLevel[0]/${SCL}|Bay[0]`

/** `createImportAddresses`: each record's place in the file, fed the records an import hands its session. */
describe('createImportAddresses', () => {
	it('same-tag siblings -> ordinals 0, 1, 2 in file order, other tags counted apart', async () => {
		const addresses = await addressesOf({ xml: siblingsOfOneTagAndAVendorNamesake })

		expect({
			scl: addresses.get('scl'),
			header: addresses.get('header'),
			s1: addresses.get('s1'),
			b1: addresses.get('b1'),
			b2: addresses.get('b2'),
			f1: addresses.get('f1'),
			f3: addresses.get('f3'),
		}).toEqual({
			scl: `/${SCL}|SCL[0]`,
			header: `/${SCL}|SCL[0]/${SCL}|Header[0]`,
			s1: `/${SCL}|SCL[0]/${SCL}|Substation[0]`,
			b1: BAY_B1,
			b2: `/${SCL}|SCL[0]/${SCL}|Substation[0]/${SCL}|VoltageLevel[0]/${SCL}|Bay[1]`,
			f1: `${BAY_B1}/${SCL}|Function[0]`,
			f3: `${BAY_B1}/${SCL}|Function[2]`,
		})
	})

	it('an element first handed as an ancestor, then at its close -> one address, its ordinal counted once', async () => {
		const addresses = await addressesOf({ xml: siblingsOfOneTagAndAVendorNamesake })

		expect({
			f2: addresses.get('f2'),
			sf1: addresses.get('sf1'),
			f3: addresses.get('f3'),
		}).toEqual({
			f2: `${BAY_B1}/${SCL}|Function[1]`,
			sf1: `${BAY_B1}/${SCL}|Function[1]/${SCL}|SubFunction[0]`,
			f3: `${BAY_B1}/${SCL}|Function[2]`,
		})
	})

	it('a vendor element beside SCL siblings of the same local name -> counted apart, its own address', async () => {
		const addresses = await addressesOf({ xml: siblingsOfOneTagAndAVendorNamesake })

		expect({ vendor: addresses.get('vendor-f0'), f1: addresses.get('f1') }).toEqual({
			vendor: `${BAY_B1}/urn:vendor|Function[0]`,
			f1: `${BAY_B1}/${SCL}|Function[0]`,
		})
	})
})

/** The address of each record of a file, by record id: the records its import hands a session, told in that order. */
async function addressesOf(params: { xml: string }): Promise<Map<string, string>> {
	const handed: { record: AnyRawRecord; ancestry: AnyRawRecord[] }[] = []
	const { project } = await createTestProject<Config>({
		sourceXml: params.xml,
		dialecteConfig: SCL_DIALECTE_CONFIG,
		hooks: {
			createImportSession: function createObservingImportSession() {
				return {
					beforeImportRecord({ record, ancestry }: BeforeImportRecordParams) {
						handed.push({ record, ancestry: [...ancestry] })
					},
				}
			},
		},
	})
	await project.destroy()
	const addresses = createImportAddresses()
	const told = new Map<string, string>()
	for (const { record, ancestry } of handed) {
		told.set(record.id, addresses.addressAtClose({ record, ancestry }))
	}
	return told
}
