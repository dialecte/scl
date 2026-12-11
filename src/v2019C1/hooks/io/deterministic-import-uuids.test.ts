import icdP1WithSomeUuidsGivenAndOneEmpty from './fixtures/icd-p1-with-some-uuids-given-and-one-empty.xml?raw'
import icdP1WithTwoTwinLns from './fixtures/icd-p1-with-two-twin-lns-without-uuids.xml?raw'
import icdP1WithVendorUuidAttributes from './fixtures/icd-p1-with-vendor-uuid-attributes.xml?raw'

import { describe, expect, it } from 'vitest'

import icdP1Version1 from '@/v2019C1/extensions/lifecycle/integration/ied/fixtures/icd-p1-2007-b-4-version-1.xml?raw'
import icdP1Version2 from '@/v2019C1/extensions/lifecycle/integration/ied/fixtures/icd-p1-2007-b-4-version-2-gaining-lphd1-and-a-faster-bus.xml?raw'
import icdP1NamingEveryElement from '@/v2019C1/extensions/lifecycle/integration/ied/fixtures/icd-p1-current-edition-version-1-naming-its-file-and-every-element.xml?raw'
import { createSclTestProject } from '@/v2019C1/test/hydrated-test'

/** An element's tag and uuid, in document order. */
type HeldUuid = [tagName: string, uuid: string]

/** An import derives each uuid the file leaves out from the file's bytes and the element's place. */
describe('deterministic import uuids', () => {
	it('v1 imported into two projects -> every element uuid equal, the document ids differ', async () => {
		const first = await createSclTestProject({ sourceXml: icdP1Version1 })
		const second = await createSclTestProject({ sourceXml: icdP1Version1 })

		const firstUuids = await uuidsOf({ opened: first })
		expect(firstUuids.length).toBeGreaterThan(5)
		const secondUuids = await uuidsOf({ opened: second })
		expect(secondUuids).toEqual(firstUuids)
		expect(second.source.documentId).not.toBe(first.source.documentId)
	})

	it('v1 and v2 imported -> no element uuid shared', async () => {
		const opened = await createSclTestProject({ sourceXml: icdP1Version1 })
		const v2 = await opened.project.importFile(
			new File([icdP1Version2], 'P1-v2.icd', { type: 'text/xml' }),
		)

		const v1Held = await uuidsOf({ opened })
		const v2Held = await uuidsOf({ opened, documentId: v2.documentId })
		const v1Uuids = new Set(v1Held.map(([, uuid]) => uuid))
		const shared = v2Held.filter(([, uuid]) => v1Uuids.has(uuid))
		expect(v2Held.length).toBeGreaterThan(5)
		expect(shared).toEqual([])
	})

	// pinned: a change to the scheme (namespace, address, name) changes these, and takes a new namespace
	it("v1's Header, SubNetwork, IED and LN0 -> their pinned uuids", async () => {
		const opened = await createSclTestProject({ sourceXml: icdP1Version1 })
		const heldUuids = await uuidsOf({ opened })
		const held = new Map(heldUuids)

		expect({
			Header: held.get('Header'),
			SubNetwork: held.get('SubNetwork'),
			IED: held.get('IED'),
			LN0: held.get('LN0'),
		}).toEqual({
			Header: '1b41d521-959b-52f5-b17e-d02f3139be2b',
			SubNetwork: 'b5b65f94-3669-5125-9d59-40564ad1ae6f',
			IED: '7cebbbba-b31d-55fb-af86-e96f58c287a6',
			LN0: '4737c75d-f7c3-586a-848d-eee8c028cb00',
		})
	})

	it('two twin LNs (prefix, class and inst alike) -> distinct uuids, the same on a second import', async () => {
		const opened = await createSclTestProject({ sourceXml: icdP1WithTwoTwinLns })
		const again = await opened.project.importFile(
			new File([icdP1WithTwoTwinLns], 'P1-twins.icd', { type: 'text/xml' }),
		)

		const held = await uuidsOf({ opened })
		const heldAgain = await uuidsOf({ opened, documentId: again.documentId })
		const twins = held.filter(([tagName]) => tagName === 'LN')
		const twinsAgain = heldAgain.filter(([tagName]) => tagName === 'LN')
		expect(twins).toHaveLength(2)
		expect(twins[0]![1]).not.toBe(twins[1]![1])
		expect(twinsAgain).toEqual(twins)
	})

	it("v1's Header -> the same on a second import of v1, not v2's; an authored Header uuid kept", async () => {
		const opened = await createSclTestProject({ sourceXml: icdP1Version1 })
		const imported = await Promise.all(
			[icdP1Version1, icdP1Version2, icdP1NamingEveryElement].map(function importOne(xml, at) {
				return opened.project.importFile(new File([xml], `P1-${at}.icd`, { type: 'text/xml' }))
			}),
		)
		const [again, v2, authored] = imported
		const v1Header = await headerUuidOf({ opened })
		const againHeader = await headerUuidOf({ opened, documentId: again!.documentId })
		const v2Header = await headerUuidOf({ opened, documentId: v2!.documentId })
		const authoredHeader = await headerUuidOf({ opened, documentId: authored!.documentId })

		expect(authoredHeaderUuidOf({ xml: icdP1NamingEveryElement })).toMatch(/^[0-9a-f-]{36}$/)
		expect({ again: againHeader, v2: v2Header === v1Header, authored: authoredHeader }).toEqual({
			again: v1Header,
			v2: false,
			authored: authoredHeaderUuidOf({ xml: icdP1NamingEveryElement }),
		})
	})
})

/** A vendor attribute named `uuid` is the vendor's: never read as the element's uuid, never written. */
describe('deterministic import uuids beside a vendor attribute named uuid', () => {
	it('an LDevice and an LN0 carrying a vendor uuid (a value, empty) -> their own uuids derived, the vendor values as given', async () => {
		const opened = await createSclTestProject({ sourceXml: icdP1WithVendorUuidAttributes })
		const again = await opened.project.importFile(
			new File([icdP1WithVendorUuidAttributes], 'P1-vendor.icd', { type: 'text/xml' }),
		)

		const held = await uuidsOf({ opened })
		const heldAgain = await uuidsOf({ opened, documentId: again.documentId })
		const { file } = await opened.project.export({ documentId: opened.source.documentId })
		const xml = await file.text()
		const own = new Map(held)
		expect({ LDevice: own.get('LDevice'), LN0: own.get('LN0') }).toEqual({
			LDevice: expect.stringMatching(/^[0-9a-f-]{36}$/),
			LN0: expect.stringMatching(/^[0-9a-f-]{36}$/),
		})
		expect(heldAgain).toEqual(held)
		expect([...xml.matchAll(/\bv:uuid="([^"]*)"/g)].map((match) => match[1])).toEqual([
			'vendor-value',
			'',
		])
	})
})

/** A uuid the file gives is kept; a write after the import still mints its own. */
describe('deterministic import uuids beside given ones and writes', () => {
	it("a file giving every uuid but its SubNetwork's -> each given uuid as given, byte for byte", async () => {
		const opened = await createSclTestProject({ sourceXml: icdP1NamingEveryElement })

		const held = await uuidsOf({ opened })
		const given = givenUuidsOf({ xml: icdP1NamingEveryElement })
		expect(given.length).toBeGreaterThan(2)
		expect(held).toEqual(expect.arrayContaining(given))
	})

	it('a file giving some uuids and one empty -> the given kept, the missing and the empty derived, the same on a second import', async () => {
		const opened = await createSclTestProject({ sourceXml: icdP1WithSomeUuidsGivenAndOneEmpty })
		const again = await opened.project.importFile(
			new File([icdP1WithSomeUuidsGivenAndOneEmpty], 'P1-mixed.icd', { type: 'text/xml' }),
		)

		const held = await uuidsOf({ opened })
		const given = givenUuidsOf({ xml: icdP1WithSomeUuidsGivenAndOneEmpty }).filter(
			([, uuid]) => uuid,
		)
		expect(given.length).toBeGreaterThan(2)
		expect(held).toEqual(expect.arrayContaining(given))
		expect(held.find(([tagName]) => tagName === 'IED')?.[1]).toMatch(/^[0-9a-f-]{36}$/)
		const heldAgain = await uuidsOf({ opened, documentId: again.documentId })
		expect(heldAgain).toEqual(held)
	})

	it('an LN written after the import, in two projects of the same file -> a uuid of its own in each', async () => {
		const lnUuids = await Promise.all(
			[1, 2].map(async function writeOne() {
				const opened = await createSclTestProject({ sourceXml: icdP1WithSomeUuidsGivenAndOneEmpty })
				await opened.source.document.transaction(async function addLn(tx) {
					await tx.addChild(
						{ tagName: 'LDevice', id: 'ld0' },
						{ tagName: 'LN', attributes: { lnClass: 'LPHD', inst: '3', lnType: 'A_LPHD' } },
					)
				})
				const { file } = await opened.project.export({ documentId: opened.source.documentId })
				const xml = await file.text()
				return /<LN\b[^>]*?\sinst="3"[^>]*?\suuid="([^"]*)"/.exec(xml)?.[1]
			}),
		)

		expect(lnUuids[0]).toMatch(/^[0-9a-f-]{36}$/)
		expect(lnUuids[1]).toMatch(/^[0-9a-f-]{36}$/)
		expect(lnUuids[1]).not.toBe(lnUuids[0])
	})
})

/** Each element's tag and uuid in a document as exported, in document order (the source document by default). */
async function uuidsOf(params: {
	opened: Awaited<ReturnType<typeof createSclTestProject>>
	documentId?: string
}): Promise<HeldUuid[]> {
	const { opened } = params
	const { file } = await opened.project.export({
		documentId: params.documentId ?? opened.source.documentId,
	})
	const xml = await file.text()
	return [...xml.matchAll(/<([A-Za-z][\w:.-]*)\b[^>]*?\suuid="([^"]*)"/g)].map(
		(match): HeldUuid => [match[1]!.replace(/^.*:/, ''), match[2]!],
	)
}

/** The Header uuid a document holds (the source document by default). */
async function headerUuidOf(params: {
	opened: Awaited<ReturnType<typeof createSclTestProject>>
	documentId?: string
}): Promise<string | undefined> {
	const held = await uuidsOf(params)
	return new Map(held).get('Header')
}

/** The Header uuid a file gives. */
function authoredHeaderUuidOf(params: { xml: string }): string | undefined {
	return /<Header\b[^>]*?\suuid="([^"]*)"/.exec(params.xml)?.[1]
}

/** Each element's tag and uuid as a file gives them, empty ones included, in file order. */
function givenUuidsOf(params: { xml: string }): HeldUuid[] {
	return [...params.xml.matchAll(/<([A-Za-z][\w:.-]*)\b[^>]*?\suuid="([^"]*)"/g)].map(
		(match): HeldUuid => [match[1]!.replace(/^.*:/, ''), match[2]!],
	)
}
