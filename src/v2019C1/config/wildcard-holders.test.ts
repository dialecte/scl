import { describe, expect, it } from 'vitest'

import {
	ALL_XMLNS_NAMESPACES,
	CUSTOM_RECORD_ID_ATTRIBUTE,
	createSclTestProject,
} from '@/v2019C1/test'
import { assertValidSclXml } from '@/v2019C1/test/assert-valid-scl-xml'

import type { Config, Scl } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'

const id = CUSTOM_RECORD_ID_ATTRIBUTE

/** Function F1, empty; function F2 holding an empty 6-100 Private, an empty tool's Private and an empty vendor Private. */
const sourceXml = /* xml */ `
	<SCL ${ALL_XMLNS_NAMESPACES} ${id}="root">
		<Substation ${id}="substation" name="S1">
			<Function ${id}="f1" name="F1" uuid="uuid-f1"/>
			<Function ${id}="f2" name="F2" uuid="uuid-f2">
				<Private ${id}="private-6-100" type="eIEC61850-6-100"/>
				<Private ${id}="private-acme" type="ACME"/>
				<v:Private xmlns:v="urn:vendor" ${id}="private-vendor" type="eIEC61850-6-100"/>
			</Function>
		</Substation>
	</SCL>
`

// Only an SCL Private of type eIEC61850-6-100 holds a 6-100 element outside the parents its definition lists.
describe('the 6-100 Private holds 6-100 content - a move', () => {
	type MoveCase = {
		/** The Private the variable is moved into. */
		into: Scl.Ref<'Private'>
		/** The variable's parent after the transaction. */
		expectedParent: string
		/** `moved`, or the key the move is refused with. */
		expectedOutcome: 'moved' | 'INVALID_PARENT_CHILD'
	}

	const testCases: Record<string, MoveCase> = {
		'a variable moved into a Private of type eIEC61850-6-100 → moved there': {
			into: { tagName: 'Private', id: 'private-6-100' },
			expectedParent: 'private-6-100',
			expectedOutcome: 'moved',
		},
		'a variable moved into a Private of another type → INVALID_PARENT_CHILD, the variable stays': {
			into: { tagName: 'Private', id: 'private-acme' },
			expectedParent: 'f1-wrapper',
			expectedOutcome: 'INVALID_PARENT_CHILD',
		},
		'a variable moved into a vendor Private of type eIEC61850-6-100 → INVALID_PARENT_CHILD, the variable stays':
			{
				into: { tagName: 'Private', id: 'private-vendor' },
				expectedParent: 'f1-wrapper',
				expectedOutcome: 'INVALID_PARENT_CHILD',
			},
	}

	for (const [name, testCase] of Object.entries(testCases)) {
		it(name, async () => {
			const { source } = await createSclTestProject({ sourceXml })
			const variable = await source.document.transaction(async function addVariable(tx) {
				return tx.addChild(
					{ tagName: 'Function', id: 'f1' },
					{ tagName: 'Variable', attributes: { name: 'VX', value: '1' } },
				)
			})
			const query = source.document.query as Core.Query<Config>
			const created = await query.getRecord(variable as Scl.Ref<'Variable'>)
			const wrapperId = created?.parent?.id

			const outcome = await source.document
				.transaction(async function move(tx) {
					await tx.any.move(variable, { parent: testCase.into })
				})
				.then(
					function moved() {
						return 'moved'
					},
					function refused(error: { cause?: { key?: string } }) {
						return error.cause?.key
					},
				)
			const after = await query.getRecord(variable as Scl.Ref<'Variable'>)
			const parent = after?.parent?.id === wrapperId ? 'f1-wrapper' : after?.parent?.id

			expect({ outcome, parent }).toEqual({
				outcome: testCase.expectedOutcome,
				parent: testCase.expectedParent,
			})
		})
	}
})

describe('the 6-100 Private holds 6-100 content - the schema assertions', () => {
	type SchemaCase = {
		/** The type of the SCL Private holding the variable. */
		privateType: string
		/** Whether the fixture is reported (`[containment]`). */
		expectedReported: boolean
	}

	const testCases: Record<string, SchemaCase> = {
		'a variable in a Private of type eIEC61850-6-100 → valid': {
			privateType: 'eIEC61850-6-100',
			expectedReported: false,
		},
		'a variable in a Private of another type → [containment]': {
			privateType: 'ACME',
			expectedReported: true,
		},
	}

	for (const [name, testCase] of Object.entries(testCases)) {
		it(name, () => {
			const xml = /* xml */ `
				<SCL ${ALL_XMLNS_NAMESPACES}>
					<Substation name="S1">
						<Function name="F1">
							<Private type="${testCase.privateType}">
								<eIEC61850-6-100:Variable name="VX" value="1"/>
							</Private>
						</Function>
					</Substation>
				</SCL>
			`
			const message = reportedMessage(() =>
				assertValidSclXml({ xml, label: 'fixture', requireComplete: false }),
			)

			expect(message.includes('[containment] <Variable> is not a valid child of <Private>')).toBe(
				testCase.expectedReported,
			)
		})
	}
})

/** The message a schema assertion throws, empty when it passes. */
function reportedMessage(run: () => void): string {
	try {
		run()
	} catch (error) {
		return (error as Error).message
	}
	return ''
}
