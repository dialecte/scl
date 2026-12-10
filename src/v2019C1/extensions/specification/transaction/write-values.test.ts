import valuesHeldValKind from './fixtures/build-values/values-held-valkind.xml?raw'
import { writeValues } from './write-values'

import { describe } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { IedValuePlan } from './build-ied.types'
import type { SclTest } from '@/v2019C1/test'

/** The held DAI general of DOI Op on the PTOC LN of LD PROT in S. */
const HELD_DAI =
	'//default:IED[@name="S"]//default:LDevice[@inst="PROT"]/default:LN[@lnClass="PTOC"]/default:DOI[@name="Op"]/default:DAI[@name="general"]'

type TestCase = SclTest.BaseXmlTestCase & {
	/** What the plan adds to the value replacing the held DAI, valKind apart. */
	plan: Partial<IedValuePlan>
}

/** A value planned on a DAI held with `valKind` RO and `valImport` true: what the plan says of `valKind` is kept. */
describe('writeValues - the valKind of a DAI held before', () => {
	const testCases: SclTest.TestCases<TestCase> = {
		'the plan keeps the held valKind → RO stays, valImport and the new Val written': {
			// the DAI general holds valKind RO, valImport true and the Val true
			sourceXml: valuesHeldValKind,
			plan: { valImport: 'true', keepsValKind: true },
			expectedQueries: [`${HELD_DAI}[@valKind="RO"][@valImport="true"][default:Val="false"]`],
		},
		'the plan gives no valKind → the held valKind is cleared': {
			// the DAI general holds valKind RO, valImport true and the Val true
			sourceXml: valuesHeldValKind,
			plan: { valImport: 'true' },
			expectedQueries: [`${HELD_DAI}[@valImport="true"][default:Val="false"]`],
			unexpectedQueries: [`${HELD_DAI}[@valKind]`],
		},
	}

	runSclTestCases.withExport<TestCase>({
		testCases,
		act: async ({ source, testCase }) => {
			await source.transaction((tx) =>
				writeValues({
					tx,
					values: [
						{
							lnode: { tagName: 'LNode', id: 'ptoc1' },
							das: { tagName: 'DAS', id: 'das-op-general' },
							path: { doi: 'Op', sdi: [], dai: { name: 'general' } },
							vals: [{ value: 'false' }],
							existing: { tagName: 'DAI', id: 'built-op-general' },
							...testCase.plan,
						},
					],
					logicalNodeOf: new Map([['ptoc1', { tagName: 'LN', id: 'ln-ptoc1' }]]),
				}),
			)
		},
	})
})
