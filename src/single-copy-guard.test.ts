import { assertSingleCopySafe } from '@dialecte/core/test'
import { describe, expect, it } from 'vitest'

/** The bound of the source scan: it reads every source of the package, which takes longer than a unit test. */
const SOURCE_SCAN_TIMEOUT_MS = 30_000

// The sources the package builds: the same exclusions as `tsconfig.build.json`.
const SOURCES = import.meta.glob<string>(
	['/src/**/*.ts', '!/src/**/*.test.ts', '!/src/**/__tests__/**'],
	{ query: '?raw', import: 'default', eager: true },
)

describe('the single-copy guard', () => {
	it(
		"the package's sources → no Symbol(, instanceof of a core class or prototype assignment outside the allow-list",
		() => {
			expect(() =>
				assertSingleCopySafe({
					sources: Object.entries(SOURCES).map(([path, text]) => ({ path, text })),
					coreImports: { packages: ['@dialecte/core'], relativeRoots: [] },
					allow: [
						{
							file: '/src/v2019C1/test/fixture-root.constants.ts',
							rule: 'symbol',
							match: "Symbol('readFixtureRoot:root-read')",
							reason:
								'a sentinel the fixture-root reader throws and catches itself: it never reaches another copy of core',
						},
					],
				}),
			).not.toThrow()
		},
		SOURCE_SCAN_TIMEOUT_MS,
	)
})
