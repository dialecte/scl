import { sha1OfText, uuidV5 } from './uuid-v5'

import { describe, expect, it } from 'vitest'

/** `sha1OfText`: the SHA-1 of a text's UTF-8 bytes. */
describe('sha1OfText', () => {
	type TestCase = { text: string; expected: string }

	describe('the published vectors', () => {
		const testCases: Record<string, TestCase> = {
			'the empty text': { text: '', expected: 'da39a3ee5e6b4b0d3255bfef95601890afd80709' },
			abc: { text: 'abc', expected: 'a9993e364706816aba3e25717850c26c9cd0d89d' },
			'the 448-bit message': {
				text: 'abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq',
				expected: '84983e441c3bd26ebaae4aa1f95129e5e54670f1',
			},
			"one million 'a'": {
				text: 'a'.repeat(1_000_000),
				expected: '34aa973cd4c4daa4f61eeb2bdbad27316534016f',
			},
		}
		for (const [name, testCase] of Object.entries(testCases)) {
			it(`${name} -> its published digest`, () => {
				expect(sha1OfText(testCase.text)).toBe(testCase.expected)
			})
		}
	})

	// the padding edges: a text ending where the length field still fits in the block, or no longer does
	describe('texts around the block edges', () => {
		const testCases: Record<string, TestCase> = {
			'55 bytes': { text: 'x'.repeat(55), expected: 'cef734ba81a024479e09eb5a75b6ddae62e6abf1' },
			'56 bytes': { text: 'x'.repeat(56), expected: '901305367c259952f4e7af8323f480d59f81335b' },
			'63 bytes': { text: 'x'.repeat(63), expected: '0ddc4e0cccd9a12850deb5abb0853a4425559fec' },
			'64 bytes': { text: 'x'.repeat(64), expected: 'bb2fa3ee7afb9f54c6dfb5d021f14b1ffe40c163' },
			'65 bytes': { text: 'x'.repeat(65), expected: '78c741ddc482e4cdf8c474a0876347a0905b6233' },
			'119 bytes': { text: 'x'.repeat(119), expected: '4300320394f7ee239bcdce7d3b8bcee173a0cd5c' },
			'120 bytes': { text: 'x'.repeat(120), expected: 'ceb2821639c4b6dcb10bce0e522ca2e608ce056d' },
		}
		for (const [name, testCase] of Object.entries(testCases)) {
			it(`${name} -> the digest of its bytes`, () => {
				expect(sha1OfText(testCase.text)).toBe(testCase.expected)
			})
		}
	})

	describe('multi-byte characters', () => {
		const testCases: Record<string, TestCase> = {
			'two-byte characters, 55 bytes in all': {
				text: `${'é'.repeat(27)}z`,
				expected: '2bac72039bd63faa2283bdd90bf43cf287563636',
			},
			'three-byte characters across a block edge, 65 bytes in all': {
				text: `${'∆'.repeat(21)}ø`,
				expected: '39379c35f7510c4d520b0ed55a60bbfece133f3c',
			},
			'a character outside the basic plane': {
				text: 'a😀b',
				expected: 'd8f2abf43e7fb847e1ea01b8422ea7e47baf2dbe',
			},
		}
		for (const [name, testCase] of Object.entries(testCases)) {
			it(`${name} -> the digest of its UTF-8 bytes`, () => {
				expect(sha1OfText(testCase.text)).toBe(testCase.expected)
			})
		}
	})
})

/** `uuidV5`: the name-based uuid of a name in a namespace. */
describe('uuidV5', () => {
	const DNS_NAMESPACE = '6ba7b810-9dad-11d1-80b4-00c04fd430c8'

	it('the published example (the DNS namespace and its example host name) -> the published uuid', () => {
		expect(uuidV5({ namespace: DNS_NAMESPACE, name: 'www.example.com' })).toBe(
			'2ed6657d-e927-568b-95e1-2665a8aea6a2',
		)
	})

	// the expected uuid computed outside this code: SHA-1 of the namespace and the name's UTF-8 bytes, its version nibble
	// 5 (a44647ca-8264-5...) and its variant bits 10 (...-9615-...) set
	it('a name with two-byte characters -> the uuid of its UTF-8 bytes', () => {
		expect(uuidV5({ namespace: DNS_NAMESPACE, name: 'ÉLÉMENT/1' })).toBe(
			'a44647ca-8264-55b1-9615-8c2fbf638272',
		)
	})

	it('a namespace written in capitals -> the uuid of the same namespace', () => {
		expect(uuidV5({ namespace: DNS_NAMESPACE.toUpperCase(), name: 'www.example.com' })).toBe(
			'2ed6657d-e927-568b-95e1-2665a8aea6a2',
		)
	})
})
