import { fileURLToPath } from 'node:url'

import { HYDRATED_TYPES_COMPILE_TIMEOUT_MS } from './__tests__/hydrated-types-compile.constants'

import ts from 'typescript'
import { afterAll, describe, expect, it } from 'vitest'

const FIXTURES_FOLDER = fileURLToPath(new URL('./__tests__', import.meta.url)).replace(/\/$/, '')
const PACKAGE_ROOT = fileURLToPath(new URL('../../..', import.meta.url)).replace(/\/$/, '')

/** The modules and aliases every case file types against; they hold no assertion of their own. */
const SHARED_FIXTURES = [
	'hydrated.types.test-modules.types.ts',
	'hydrated.types.test-modules.verbs.ts',
	'hydrated.types.test-modules.constants.ts',
] as const

/** One fixture file per case: an unmet `expectTypeOf` or an unused `@ts-expect-error` in it is a diagnostic. */
const CASE_FIXTURES = {
	1: 'hydrated.types.test-modules.case-1.ts',
	2: 'hydrated.types.test-modules.case-2.ts',
	3: 'hydrated.types.test-modules.case-3.ts',
	4: 'hydrated.types.test-modules.case-4.ts',
	5: 'hydrated.types.test-modules.case-5.ts',
	6: 'hydrated.types.test-modules.case-6.ts',
} as const

/** The program of the six case fixtures, built at the first case that needs it and read by every case of the file. */
let program: ts.Program | undefined

function compileFixtures(): ts.Program {
	if (program) return program
	const config = ts.readConfigFile(`${PACKAGE_ROOT}/tsconfig.vitest.json`, ts.sys.readFile)
	const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, PACKAGE_ROOT)
	program = ts.createProgram({
		rootNames: Object.values(CASE_FIXTURES).map((file) => `${FIXTURES_FOLDER}/${file}`),
		options: { ...parsed.options, noEmit: true, composite: false, incremental: false },
	})
	return program
}

afterAll(function releaseProgram() {
	program = undefined
})

/** The diagnostics of one case fixture and the shared files, one readable `file:line TScode message` each. */
function diagnosticsOf(params: { caseFile: string }): string[] {
	const compiled = compileFixtures()
	return [params.caseFile, ...SHARED_FIXTURES].flatMap(function diagnosticsOfFile(file) {
		const source = compiled.getSourceFile(`${FIXTURES_FOLDER}/${file}`)
		if (!source) return [`${file}: not part of the program`]
		return [
			...compiled.getSyntacticDiagnostics(source),
			...compiled.getSemanticDiagnostics(source),
		].map(function describeDiagnostic(diagnostic) {
			const line = diagnostic.file
				? diagnostic.file.getLineAndCharacterOfPosition(diagnostic.start ?? 0).line + 1
				: 0
			const message = ts.flattenDiagnosticMessageText(diagnostic.messageText, ' ')
			return `${file}:${line} TS${diagnostic.code} ${message}`
		})
	})
}

const CASES = [
	{
		title:
			'a local query verb typed Scl.ExtendedQuery<LocalModules> → core verbs, the SCL groups (info.of) and the local modules typed',
		caseFile: CASE_FIXTURES[1],
	},
	{
		title:
			'handed.extend(LOCAL_MODULES).query.ports.describeAll → its params and inferred answer, not any',
		caseFile: CASE_FIXTURES[2],
	},
	{
		title:
			'a local transaction verb typed Scl.ExtendedTransaction<LocalModules> → tx sees the query and transaction groups of every module',
		caseFile: CASE_FIXTURES[3],
	},
	{
		title:
			'a module function typed with Scl.ExtendedDocument<LocalModules> → compiles (self-reference)',
		caseFile: CASE_FIXTURES[4],
	},
	{
		title: 'extend chained twice → assignable to Scl.ExtendedDocument<LocalModules>',
		caseFile: CASE_FIXTURES[5],
	},
	{
		title: 'a wrong argument or an unknown group on a local verb → a type error',
		caseFile: CASE_FIXTURES[6],
	},
]

describe('hydrated local extension typing', () => {
	it.each(CASES)(
		'$title',
		function compilesWithoutDiagnostics({ caseFile }) {
			expect(diagnosticsOf({ caseFile })).toEqual([])
		},
		HYDRATED_TYPES_COMPILE_TIMEOUT_MS,
	)
})
