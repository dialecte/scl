import * as copyA from '@dialecte/core'
import { beforeAll, describe, expect, it, vi } from 'vitest'

import { ALL_XMLNS_NAMESPACES, CUSTOM_RECORD_ID_ATTRIBUTE, runSclTestCases } from '@/v2019C1/test'

import type * as OfEachModule from './of-each'
import type { SclTest } from '@/v2019C1/test'

const id = CUSTOM_RECORD_ID_ATTRIBUTE
const ns = ALL_XMLNS_NAMESPACES

/** A Bay named B1 under a Substation and a VoltageLevel, with a sibling Bay. */
const BAY_XML = /* xml */ `
	<SCL ${ns} ${id}="root">
		<Substation name="S1" ${id}="s1">
			<VoltageLevel name="V1" ${id}="vl1">
				<Bay name="B1" ${id}="bay1"/>
				<Bay name="B0" ${id}="bay0"/>
			</VoltageLevel>
		</Substation>
	</SCL>
`

// scl's own module graph evaluated a second time, against a second copy of core: what an app gets when it loads a
// package that bundles its own copy of core
describe('ofEach - a transaction of a Document of another copy of core', () => {
	let copyB: typeof copyA
	let ofEachOfCopyB: typeof OfEachModule.ofEach

	beforeAll(async function loadSecondCopy() {
		vi.resetModules()
		copyB = await import('@dialecte/core')
		ofEachOfCopyB = (await import('./of-each')).ofEach
	})

	it("a node test importing @dialecte/core again after resetModules → a second copy, its Transaction not the first copy's", function secondCopyIsDistinct() {
		expect(ofEachOfCopyB).toBeTypeOf('function')
		expect(copyB.Transaction).not.toBe(copyA.Transaction)
		expect(copyB.Query).not.toBe(copyA.Query)
	})

	type TestCase = SclTest.BaseXmlTestCase & {
		expected: { title: string }
	}

	const testCases: SclTest.TestCases<TestCase> = {
		'a transaction of a second-copy Document describing a given record → its staged attributes': {
			sourceXml: BAY_XML,
			expected: { title: 'B9' },
		},
	}

	runSclTestCases.withoutExport<TestCase>({
		testCases,
		act: async ({ source, testCase }) => {
			expect(copyB.Transaction).not.toBe(copyA.Transaction)
			const described: { info?: unknown } = {}
			await source.transaction(async function describeStale(tx) {
				expect(tx).toBeInstanceOf(copyA.Transaction)
				const stale = await tx.getRecord({ tagName: 'Bay', id: 'bay1' })
				await tx.update({ tagName: 'Bay', id: 'bay1' }, { attributes: { name: 'B9' } })
				const [info] = await ofEachOfCopyB(tx, stale ? [stale] : [])
				described.info = info
			})
			expect(described.info).toEqual(testCase.expected)
		},
	})
})
