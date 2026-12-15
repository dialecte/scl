/// <reference types="vite/client" />

import BindingsByUuidOnlyWithPrivatesXml from './fixtures/ssd-bay-signals-bindings-by-uuid-only-with-privates.xml?raw'
import OneInputKeptBesideAPrivateXml from './fixtures/ssd-bay-signals-bindings-one-input-kept-beside-a-private.xml?raw'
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

// A Private is something of its own: an output holding one is written without its source. An Inputs or Outputs is not
// one: when the cut leaves out its every input or output, it goes, a Private beside them with it, as a delete does.
describe('extract.ssd - a binding by uuid only beside a Private', () => {
	const testCases: SclTest.TestCases<OutputCase> = {
		// S's PTOC: an output by uuid only holding a Private of its own; an input by uuid only, its Inputs holding a Private
		'an output holding a Private of its own → written without its source; an input dropped → its Inputs not written, its Private with it':
			{
				sourceXml: BindingsByUuidOnlyWithPrivatesXml,
				targetXml: emptyTarget,
				warnings: ['input-removed extref-from-o', 'input-unbound extctrl-to-o'],
				expectedQueries: [
					'//default:LN[@lnClass="PTOC"]/default:Outputs/default:ExtCtrl[not(@lnUuid)]/default:Private[@type="vendor-note"]',
					'/default:SCL[count(//default:IED[@name="S"]//default:Private[@type="vendor-note"])=1]',
				],
				unexpectedQueries: ['//default:IED[@name="S"]//default:LN[@lnClass="PTOC"]/default:Inputs'],
			},
		// S's PTOC: its Inputs holding a Private, the input by uuid only from O and an input from S's own LLN0
		'an input dropped, another kept, beside a Private of their Inputs → the Inputs written with the kept input and its Private':
			{
				sourceXml: OneInputKeptBesideAPrivateXml,
				targetXml: emptyTarget,
				warnings: ['input-removed extref-from-o', 'input-unbound extctrl-to-o'],
				expectedQueries: [
					'//default:IED[@name="S"]//default:LN[@lnClass="PTOC"]/default:Inputs[count(default:ExtRef)=1][count(default:Private)=1]/default:Private[@type="vendor-note"][.="kept"]',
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
