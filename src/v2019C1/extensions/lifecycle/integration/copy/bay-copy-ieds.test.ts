import { b1CarryingIeds } from './bay-copy-ieds-helpers'
import { applyCopy, copyTarget, reportCopy } from './copy-helpers'
import iedsXml from './fixtures/a-bay-holding-ieds.xml?raw'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { SsdCopyCase } from './copy-helpers.types'
import type { DiffReport } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'

/** A report with nothing in it: the refusal at the apply's entry comes before the report is read. */
const AN_EMPTY_REPORT: DiffReport = {
	instances: [],
	needsDecisions: false,
	summary: { added: 0, removed: 0, modified: 0, moved: 0, kept: 0 },
	mappings: [],
	templateInstances: [],
}

// a-bay-holding-ieds.xml: B1's logical nodes are bound to PA and PB (each serves B1 alone), and to SH (which also serves B2);
// PZ and PX serve nothing of B1. PA lists PB in its GOOSE gcbA (appID GA); PB subscribes to gcbA and to PX's gcbX, PA to gcbX.

const COPY = '//default:Bay[@name="B1_1"]'
const IED_PA_1 = '//default:IED[@name="PA_1"]'
const IED_PB_1 = '//default:IED[@name="PB_1"]'

/** The LNode of B1_1 bound to the copy of an IED: it names the copy and its `lnUuid` is its logical node's uuid. */
function boundToCopyOf(params: { iedName: string; original: string }): string {
	const { iedName, original } = params
	return `${COPY}/default:LNode[@iedName="${iedName}"][@lnUuid=//default:IED[@name="${iedName}"]//default:LN[@lnClass="GGIO"]/@uuid][@lnUuid!="${original}"]`
}

// Only an IED the Bay alone uses travels with it: one that also serves another Bay, or serves nothing of this one, is refused,
// in the report and in the apply, naming it.
describe('bay copy carrying IEDs - what is refused', () => {
	type RefusedCase = SclTest.BaseXmlTestCase & { copy: SsdCopyCase; expected: string }

	const testCases: SclTest.TestCases<RefusedCase> = {
		// SH serves a logical node of B2 too
		'SH named → refused: SH is shared with another Bay (OPTION_NOT_AVAILABLE, ied-shared, copiedIeds sh)':
			{
				sourceXml: iedsXml,
				copy: b1CarryingIeds(['sh']),
				expected: 'OPTION_NOT_AVAILABLE ied-shared copiedIeds sh',
			},
		// PZ serves no logical node of B1
		'PZ named → refused: PZ is bound to nothing in the Bay (OPTION_NOT_AVAILABLE, ied-not-bound, copiedIeds pz)':
			{
				sourceXml: iedsXml,
				copy: b1CarryingIeds(['pz']),
				expected: 'OPTION_NOT_AVAILABLE ied-not-bound copiedIeds pz',
			},
		// PA is full, SH is not: the set is refused for SH
		'PA and SH named → refused for SH, the set is refused whole': {
			sourceXml: iedsXml,
			copy: b1CarryingIeds(['pa', 'sh']),
			expected: 'OPTION_NOT_AVAILABLE ied-shared copiedIeds sh',
		},
	}

	function describeRefusal(error: unknown): string {
		const dialecteError = toDialecteError(error)
		const meta = dialecteError?.meta as
			| { reason?: string; option?: string; value?: string }
			| undefined
		return `${dialecteError?.key} ${meta?.reason} ${meta?.option} ${meta?.value}`
	}

	async function act({ testCase, source }: SclTest.ActParams<RefusedCase>): Promise<void> {
		const reported = reportCopy({ document: source, copy: testCase.copy }).then(
			() => 'reported',
			describeRefusal,
		)
		await expect(reported).resolves.toBe(testCase.expected)
		const applied = source
			.transaction(async function applyTheCopy(tx) {
				const target = copyTarget({ sourceQuery: source.query, copy: testCase.copy })
				await tx.lifecycle.apply({ ...target, report: AN_EMPTY_REPORT })
			})
			.then(() => 'applied', describeRefusal)
		await expect(applied).resolves.toBe(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// The IEDs named are copied with the Bay as one set, each as an IED copy is (named first, the connections beside the
// original's, identifiers renewed), the logical nodes of the copy bound to the copies.
describe('bay copy carrying IEDs - the copy written', () => {
	type WrittenCase = SclTest.BaseXmlTestCase & { copy: SsdCopyCase }

	const testCases: SclTest.TestCases<WrittenCase> = {
		// PA and PB serve B1 alone
		'B1 with PA and PB → PA_1 and PB_1 written, the other IEDs held once, the originals unchanged':
			{
				sourceXml: iedsXml,
				copy: b1CarryingIeds(['pa', 'pb']),
				expectedQueries: [
					IED_PA_1,
					IED_PB_1,
					'/default:SCL[count(default:IED)=7]',
					'//default:IED[@name="PA"]//default:GSEControl[@name="gcbA"][@appID="GA"]',
				],
			},
		// the logical nodes of the copy follow the IEDs
		'B1 with PA and PB → the LNodes of B1_1 bound to PA_1 and PB_1, the SH one released, the originals bound':
			{
				sourceXml: iedsXml,
				copy: b1CarryingIeds(['pa', 'pb']),
				expectedQueries: [
					boundToCopyOf({ iedName: 'PA_1', original: 'pa-ln' }),
					boundToCopyOf({ iedName: 'PB_1', original: 'pb-ln' }),
					`${COPY}[count(default:LNode[@iedName="None"][not(@lnUuid)])=1]`,
					'//default:Bay[@name="B1"]/default:LNode[@uuid="ln-a"][@iedName="PA"][@lnUuid="pa-ln"]',
					'//default:Bay[@name="B1"]/default:LNode[@uuid="ln-b"][@iedName="PB"][@lnUuid="pb-ln"]',
					'//default:Bay[@name="B1"]/default:LNode[@uuid="ln-sh1"][@iedName="SH"][@lnUuid="sh-ln"]',
				],
				unexpectedQueries: [
					`${COPY}/default:LNode[@iedName="PA"]`,
					`${COPY}/default:LNode[@iedName="PB"]`,
				],
			},
		// PA lists PB, PB subscribes to PA: both inside the set
		'B1 with PA and PB → PA_1 lists PB_1 once, PA still lists PB only; PB_1 subscribes to PA_1, nothing to PA':
			{
				sourceXml: iedsXml,
				copy: b1CarryingIeds(['pa', 'pb']),
				expectedQueries: [
					`${IED_PA_1}//default:GSEControl[@name="gcbA"][count(default:IEDName)=1]/default:IEDName[.="PB_1"]`,
					'//default:IED[@name="PA"]//default:GSEControl[@name="gcbA"][count(default:IEDName)=1]/default:IEDName[.="PB"]',
					`${IED_PB_1}//default:ExtRef[@iedName="PA_1"][@srcCBName="gcbA"]`,
				],
				unexpectedQueries: [
					`${IED_PA_1}//default:IEDName[.="PB"]`,
					`${IED_PB_1}//default:ExtRef[@iedName="PA"]`,
					'//default:IED[@name="PA"]//default:IEDName[.="PB_1"]',
				],
			},
		// GA is taken by PA, GA_1 by PB: a copy of each numbers on from the first free value
		'B1 with PA and PB → the renewed appIDs are distinct: PA_1 holds GA_2, PB_1 holds GA_3': {
			sourceXml: iedsXml,
			copy: b1CarryingIeds(['pa', 'pb']),
			expectedQueries: [
				`${IED_PA_1}//default:GSEControl[@name="gcbA"][@appID="GA_2"]`,
				`${IED_PB_1}//default:GSEControl[@name="gcbB"][@appID="GA_3"]`,
			],
		},
		// the specification of ln-a names PA
		'B1 with PA and PB → the specification IED of the copy of ln-a names PA_1, the original’s PA': {
			sourceXml: iedsXml,
			copy: b1CarryingIeds(['pa', 'pb']),
			expectedQueries: [
				`${COPY}/default:LNode[@iedName="PA_1"]/default:Private/v2019C1:LNodeSpecNaming[@sIedName="PA_1"]`,
				'//default:LNode[@uuid="ln-a"]/default:Private/v2019C1:LNodeSpecNaming[@sIedName="PA"]',
			],
		},
		// PA and PB each hold an address on N1
		'B1 with PA and PB → each copy connected beside its original on N1, without the address': {
			sourceXml: iedsXml,
			copy: b1CarryingIeds(['pa', 'pb']),
			expectedQueries: [
				'//default:SubNetwork[@name="N1"]/default:ConnectedAP[@iedName="PA_1"][not(default:Address)]',
				'//default:SubNetwork[@name="N1"]/default:ConnectedAP[@iedName="PB_1"][not(default:Address)]',
				'//default:ConnectedAP[@iedName="PA"][default:Address]',
				'//default:ConnectedAP[@iedName="PB"][default:Address]',
			],
		},
		// logical devices named L and L_1
		'B1 with PA and PB → the renewed ldNames are distinct: PA_1 holds L_2, PB_1 holds L_3': {
			sourceXml: iedsXml,
			copy: b1CarryingIeds(['pa', 'pb']),
			expectedQueries: [
				`${IED_PA_1}//default:LDevice[@inst="LD0"][@ldName="L_2"]`,
				`${IED_PB_1}//default:LDevice[@inst="LD0"][@ldName="L_3"]`,
			],
		},
		// PB lists its project's file and another's
		'B1 with PA and PB → PB_1 keeps the project’s entry only, the other project’s left out': {
			sourceXml: iedsXml,
			copy: b1CarryingIeds(['pa', 'pb']),
			expectedQueries: [
				`${IED_PB_1}/default:MinRequestedSCDFiles[count(default:MinRequestedSCDFile)=1]/default:MinRequestedSCDFile[@fileUuid="a0000000-0000-4000-8000-000000000100"]`,
			],
			unexpectedQueries: [`${IED_PB_1}//default:MinRequestedSCDFile[@fileName="another"]`],
		},
		// PB is left out: it stays bound to the original
		'B1 with PA only → PA_1 written, PB and SH LNodes released, the one of PA bound to PA_1': {
			sourceXml: iedsXml,
			copy: b1CarryingIeds(['pa']),
			expectedQueries: [
				IED_PA_1,
				'/default:SCL[count(default:IED)=6]',
				boundToCopyOf({ iedName: 'PA_1', original: 'pa-ln' }),
				`${COPY}[count(default:LNode[@iedName="None"][not(@lnUuid)])=2]`,
				// the original keeps its list
				'//default:IED[@name="PA"]//default:GSEControl[@name="gcbA"]/default:IEDName[.="PB"]',
			],
			// a copy's block lists nobody outside the set, PB the original included
			unexpectedQueries: ['//default:IED[@name="PB_1"]', `${IED_PA_1}//default:IEDName`],
		},
	}

	async function act({
		testCase,
		source,
	}: SclTest.ActParams<WrittenCase>): Promise<SclTest.ActResult> {
		await expect(applyCopy({ document: source, copy: testCase.copy })).resolves.toBe('committed')
		return { assertOn: 'source' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// What the IEDs of the set keep naming outside the set is decided once, for the whole set.
describe('bay copy carrying IEDs - the report', () => {
	type ReportedCase = SclTest.BaseXmlTestCase & { copy: SsdCopyCase; expected: unknown }

	const testCases: SclTest.TestCases<ReportedCase> = {
		// PA and PB each subscribe to PX; PB's input of PA is inside the set
		'B1 with PA and PB → one input group listing the two inputs of PX, none repeated, an IED group each':
			{
				sourceXml: iedsXml,
				copy: b1CarryingIeds(['pa', 'pb']),
				expected: {
					groupIdsAreUnique: true,
					inputGroupRows: ['pa-in1', 'pb-in2'],
					iedGroups: 2,
				},
			},
	}

	async function act({ testCase, source }: SclTest.ActParams<ReportedCase>): Promise<void> {
		const reported = reportCopy({ document: source, copy: testCase.copy }).then((report) => {
			const groups = report.instances.flatMap((instance) => instance.groups)
			const ids = groups.map((group) => group.id)
			return {
				groupIdsAreUnique: ids.length === new Set(ids).size,
				inputGroupRows: groups
					.filter((group) => group.id === 'outside-references:input')
					.flatMap((group) => group.references ?? [])
					.map((row) => row.holder.id)
					.sort(),
				iedGroups: groups.filter(
					(group) => group.kind !== 'references' && group.primary.tagName === 'IED',
				).length,
			}
		})
		await expect(reported).resolves.toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})
