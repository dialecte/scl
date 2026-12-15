import manifest from '../package.json'

import { describe, expect, it } from 'vitest'

type Manifest = {
	dependencies?: Record<string, string>
	devDependencies?: Record<string, string>
	peerDependencies?: Record<string, string>
	peerDependenciesMeta?: Record<string, { optional?: boolean }>
}

const CORE_PACKAGE = '@dialecte/core'
const declared: Manifest = manifest

describe('package.json', () => {
	it('core is a peer dependency at ^0.23.0 and a dev dependency, not a plain dependency', () => {
		expect({
			dependency: declared.dependencies?.[CORE_PACKAGE],
			dev: declared.devDependencies?.[CORE_PACKAGE],
			peer: declared.peerDependencies?.[CORE_PACKAGE],
		}).toEqual({ dependency: undefined, dev: '0.23.0', peer: '^0.23.0' })
		expect(declared.peerDependenciesMeta?.[CORE_PACKAGE]?.optional).not.toBe(true)
	})
})
