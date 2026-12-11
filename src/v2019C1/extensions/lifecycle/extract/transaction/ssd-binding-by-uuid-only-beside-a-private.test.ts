/// <reference types="vite/client" />

import BindingsByUuidOnlyWithPrivatesXml from './fixtures/ssd-bay-signals-bindings-by-uuid-only-with-privates.xml?raw'
import { ssd } from './ssd'

import { describe, expect } from 'vitest'

import { ALL_XMLNS_NAMESPACES, CUSTOM_RECORD_ID_ATTRIBUTE, runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

type OutputCase = SclTest.BaseXmlTestCase & {
	targetXml: string
	/** The `input-removed` and `input-unbound` warnings, each `<code> <source id>`. */
	warnings: string[]
}

const emptyTarget = /* xml */ `<SCL ${ALL_XMLNS_NAMESPACES} ${CUSTOM_RECORD_ID_ATTRIBUTE}="empty-target"/>`
const bay = { tagName: 'Bay', id: 'q01' } as Scl.Ref<'Bay'>
const BINDING_CODES: readonly string[] = ['input-removed', 'input-unbound']

// A Private is something of its own: an output holding one is written without its source, an Inputs or Outputs holding
// one beside what the cut leaves out stays.
describe('extract.ssd - a binding by uuid only beside a Private', () => {
	const testCases: SclTest.TestCases<OutputCase> = {
		// S's PTOC: an output by uuid only holding a Private of its own; an input by uuid only, its Inputs holding a Private
		'an output holding a Private of its own → written without its source; an input dropped → its Inputs kept with its Private':
			{
				sourceXml: BindingsByUuidOnlyWithPrivatesXml,
				targetXml: emptyTarget,
				warnings: ['input-removed extref-from-o', 'input-unbound extctrl-to-o'],
				expectedQueries: [
					'//default:LN[@lnClass="PTOC"]/default:Outputs/default:ExtCtrl[not(@lnUuid)]/default:Private[@type="vendor-note"]',
					'//default:LN[@lnClass="PTOC"]/default:Inputs[not(default:ExtRef)]/default:Private[@type="vendor-note"]',
				],
			},
	}

	runSclTestCases.withExport<OutputCase>({ testCases, act: extractBay })
})

/** Extract the bay as an SSD carrying S: the binding warnings it returns are the expected ones. */
async function extractBay({
	source,
	target,
	testCase,
}: SclTest.ActParams<OutputCase>): Promise<SclTest.ActResult> {
	if (!target) throw new Error('target required')
	const result = await target.transaction(async function extractTheBay(tx) {
		return ssd(tx, {
			sourceQuery: source.query,
			scopeRef: bay,
			tool: 'TEST',
			who: 'test',
			ieds: [{ tagName: 'IED', id: 'ied-s' }],
		})
	})
	const described = result.warnings
		.filter((warning) => BINDING_CODES.includes(warning.code))
		.map((warning) => `${warning.code} ${'source' in warning ? warning.source.id : ''}`)
	expect(described.sort()).toEqual([...testCase.warnings].sort())
	return { assertOn: 'target' }
}
