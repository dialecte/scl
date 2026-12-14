/// <reference types="vite/client" />

import OutputByUuidOnlyBesideAPrivateXml from './fixtures/ssd-bay-signals-output-by-uuid-only-beside-a-private.xml?raw'
import OutputByUuidOnlyXml from './fixtures/ssd-bay-signals-output-by-uuid-only.xml?raw'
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

// An output naming an IED not carried by its uuid only has no names to keep: reduced, it holds nothing of its own and is
// not written, as in any cut; its Outputs goes with it, a Private beside it with it, as a delete does.
describe('extract.ssd - an output naming an IED not carried by its uuid only', () => {
	const testCases: SclTest.TestCases<OutputCase> = {
		// S's PTOC: an output naming O's GGIO by its uuid only, nothing else
		'the output of S holding nothing but its uuid binding to O → not written, its Outputs with it':
			{
				sourceXml: OutputByUuidOnlyXml,
				targetXml: emptyTarget,
				warnings: ['input-removed extctrl-to-o'],
				expectedQueries: ['//default:IED[@name="S"]//default:LN[@lnClass="PTOC"]/default:Inputs'],
				unexpectedQueries: ['//default:ExtCtrl', '//default:Outputs'],
			},
		// S's PTOC: the same output, its Outputs holding a Private beside it
		'the same output, its Outputs holding a Private → the output not written, nor its Outputs with its Private':
			{
				sourceXml: OutputByUuidOnlyBesideAPrivateXml,
				targetXml: emptyTarget,
				warnings: ['input-removed extctrl-to-o'],
				expectedQueries: ['//default:IED[@name="S"]//default:LN[@lnClass="PTOC"]/default:Inputs'],
				unexpectedQueries: [
					'//default:ExtCtrl',
					'//default:IED[@name="S"]//default:LN[@lnClass="PTOC"]/default:Outputs',
					'//default:Private[@type="vendor-note"]',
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
