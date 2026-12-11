/// <reference types="vite/client" />

import RealIedWithAnOutputHoldingNothingElseXml from './fixtures/cid-real-ied-with-an-output-holding-nothing-else.xml?raw'

import { describe, expect } from 'vitest'

import { ALL_XMLNS_NAMESPACES, runSclTestCases } from '@/v2019C1/test'

import type { CidExtractParams } from './ied.types'
import type { SclTest } from '@/v2019C1/test'

type OutputCase = SclTest.BaseXmlTestCase & {
	targetXml: string
	/** Warnings the result holds, each equal to one returned warning. */
	expectedWarnings: Record<string, unknown>[]
}

const CID = {
	fileType: 'CID',
	iedRef: { tagName: 'IED', id: 'selected-ied' },
	interactingIeds: 'none',
	tool: 'TEST',
	who: 'test',
} as const satisfies Omit<CidExtractParams, 'sourceQuery'>

const emptyTarget = /* xml */ `<SCL ${ALL_XMLNS_NAMESPACES} dev:db-id="empty-target"/>`

const ptoc = '/default:SCL/default:IED[@name="Selected"]//default:LN[@lnClass="PTOC"]'

// An output a CID reduces to nothing of its own (bound to an IED the file does not hold, holding nothing but that binding)
// is not written, as an input without an internal address; one holding an internal address keeps it.
describe('extract IED as CID - an output holding nothing but its binding to an IED the file does not hold', () => {
	const testCases: SclTest.TestCases<OutputCase> = {
		// Selected's PTOC: an output to Other with an internal address (TripOut), one holding nothing but its binding to Other
		'output of PTOC bound to Other, holding nothing but that binding -> left out, the one with an internal address kept':
			{
				sourceXml: RealIedWithAnOutputHoldingNothingElseXml,
				targetXml: emptyTarget,
				expectedQueries: [
					`${ptoc}/default:Outputs[count(default:ExtCtrl)=1]/default:ExtCtrl[@intAddr="TripOut"][not(@iedName)]`,
				],
				expectedWarnings: [
					{
						code: 'input-removed',
						source: { tagName: 'ExtCtrl', id: 'extctrl-OutputWithoutAddress' },
						iedName: 'Other',
					},
				],
			},
	}

	runSclTestCases.withExport({ testCases, act: exportCid })
})

/** Export the selected IED as a CID into the empty target: the warnings it returns hold each expected one. */
async function exportCid({
	source,
	target,
	testCase,
}: SclTest.ActParams<OutputCase>): Promise<SclTest.ActResult> {
	if (!target) throw new Error('target required')
	const exported = target.transaction(async function exportTheCid(tx) {
		return tx.lifecycle.extract.ied({ ...CID, sourceQuery: source.query })
	})
	await expect(exported).resolves.toMatchObject({ fileName: 'Selected.cid' })
	const { warnings } = await exported
	expect(warnings).toEqual(expect.arrayContaining(testCase.expectedWarnings))
	return { assertOn: 'target' }
}
