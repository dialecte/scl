import { createSclTestProject } from './hydrated-test'
import { ALL_XMLNS_NAMESPACES, XMLNS_SCL_NAMESPACE } from './scl-xmlns.constants'

import { describe, expect, it } from 'vitest'

/** A root declaring the namespaces only: no version, as a first-edition file's root. */
const FIRST_EDITION_ROOT = XMLNS_SCL_NAMESPACE

type EditionCase = {
	sourceXml: string
	targetXml?: string
	editionOneRoot?: string
	/** The message the call rejects with, absent when the project opens. */
	expected: ReturnType<typeof expect.stringContaining> | undefined
}

// A given document states the SCL edition of its root, as every file of the current edition does: a root stating its
// version states its revision and release too, always; a root stating no version is a first-edition file, refused
// unless the test says it is one on purpose (`editionOneRoot`, with the reason). An opt-in on a root stating its
// version, or without a reason, is refused too.
describe('createSclTestProject - the edition a given document states', () => {
	const testCases: Record<string, EditionCase> = {
		'a root stating version 2007 revision C release 5 → opens': {
			sourceXml: /* xml */ `<SCL ${ALL_XMLNS_NAMESPACES}><Header id="h"/></SCL>`,
			expected: undefined,
		},
		'a root stating no version → refused, naming the source document': {
			sourceXml: /* xml */ `<SCL ${FIRST_EDITION_ROOT}><Header id="h"/></SCL>`,
			expected: expect.stringContaining('the source document states no SCL version'),
		},
		'a root stating no version, editionOneRoot given → opens': {
			sourceXml: /* xml */ `<SCL ${FIRST_EDITION_ROOT}><Header id="h"/></SCL>`,
			editionOneRoot: 'a first-edition device file',
			expected: undefined,
		},
		'a root stating its version, editionOneRoot given → refused, the opt-in stale': {
			sourceXml: /* xml */ `<SCL ${ALL_XMLNS_NAMESPACES}><Header id="h"/></SCL>`,
			editionOneRoot: 'a first-edition device file',
			expected: expect.stringContaining(
				'editionOneRoot is given but every given document states its SCL version',
			),
		},
		'a root stating version 2007 without revision and release → refused, naming what it lacks': {
			sourceXml: /* xml */ `<SCL ${XMLNS_SCL_NAMESPACE} version="2007"><Header id="h"/></SCL>`,
			expected: expect.stringContaining(
				'the source document states SCL version 2007 but not its revision and release',
			),
		},
		'a root stating version and revision without release → refused, naming the release': {
			sourceXml: /* xml */ `<SCL ${XMLNS_SCL_NAMESPACE} version="2007" revision="C"><Header id="h"/></SCL>`,
			expected: expect.stringContaining(
				'the source document states SCL version 2007 but not its release',
			),
		},
		'a root stating version without release, editionOneRoot given → refused, the opt-in covers no version only':
			{
				sourceXml: /* xml */ `<SCL ${XMLNS_SCL_NAMESPACE} version="2007" revision="C"><Header id="h"/></SCL>`,
				editionOneRoot: 'a first-edition device file',
				expected: expect.stringContaining(
					'the source document states SCL version 2007 but not its release',
				),
			},
		'a root stating version 2003 alone → opens, a first-edition file names no revision or release':
			{
				sourceXml: /* xml */ `<SCL ${XMLNS_SCL_NAMESPACE} version="2003"><Header id="h"/></SCL>`,
				expected: undefined,
			},
		'a target stating version and revision without release → refused, naming the target': {
			sourceXml: /* xml */ `<SCL ${ALL_XMLNS_NAMESPACES}><Header id="h"/></SCL>`,
			targetXml: /* xml */ `<SCL ${XMLNS_SCL_NAMESPACE} version="2007" revision="C"><Header id="t"/></SCL>`,
			expected: expect.stringContaining(
				'the target document states SCL version 2007 but not its release',
			),
		},
		'a root stating no version, editionOneRoot empty → refused, no reason': {
			sourceXml: /* xml */ `<SCL ${FIRST_EDITION_ROOT}><Header id="h"/></SCL>`,
			editionOneRoot: '',
			expected: expect.stringContaining('editionOneRoot needs the reason'),
		},
	}

	for (const [title, testCase] of Object.entries(testCases)) {
		it(title, async () => {
			const opened = createSclTestProject({
				sourceXml: testCase.sourceXml,
				targetXml: testCase.targetXml,
				editionOneRoot: testCase.editionOneRoot,
			}).then(
				() => undefined,
				(error: unknown) => (error instanceof Error ? error.message : String(error)),
			)
			const message = await opened
			expect(message).toEqual(testCase.expected)
		})
	}
})
