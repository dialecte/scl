import { applyCopyFrom, reportCopyFrom } from './copy-helpers'
import anotherXml from './fixtures/another-scd-of-the-project.xml?raw'
import iedsXml from './fixtures/ieds-to-copy.scd.xml?raw'
import {
	decideFamilies,
	iedCopyOf,
	iedNamed,
	referenceRows,
	warningCodes,
} from './ied-copy-helpers'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { DiffReport } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'

// ieds-to-copy.scd.xml (the source): P2 on N1 and N2, subscribing P9 and P8. another-scd-of-the-project.xml (the target):
// N1 (the source's N1 by uuid), P9 (the source's P9 by uuid, its gcb9 listing nobody) and P3; no N2, no P8, no P2.

const TARGET_ROOT = { tagName: 'SCL', id: 'target' } as const
const P2_FROM_SOURCE = { ...iedCopyOf('p2'), anchor: TARGET_ROOT }

type AnotherCase = SclTest.BaseXmlTestCase & { targetXml: string }

// An IED copied from another document of the project is written there under its name when the name is free, its
// connections on the subnetworks the target holds by uuid, the others added whole without addresses, its types reused.
describe('ied copy from another document - the IED written', () => {
	const testCases: SclTest.TestCases<AnotherCase> = {
		// P2 into the other document
		// the target lacks the name P2
		'P2 into the other document → IED P2 under its own name, fresh uuids, its lineage and source files as copied':
			{
				sourceXml: iedsXml,
				targetXml: anotherXml,
				expectedQueries: [
					`${iedNamed('P2')}[@manufacturer="ACME"][@templateUuid="a0000000-0000-4000-8000-000000000019"][not(@uuid="a0000000-0000-4000-8000-000000000030")]`,
					`${iedNamed('P2')}/default:IEDSourceFiles/default:SclFileReference[@fileType="ICD"]`,
				],
				unexpectedQueries: [iedNamed('P2_1')],
			},
		// the other document holds N1 by the same uuid and not N2; P2 is on both
		'P2 into the other document → N1 matched by uuid holding the connection of P2, N2 added whole holding only P2’s, no address':
			{
				sourceXml: iedsXml,
				targetXml: anotherXml,
				expectedQueries: [
					`//default:SubNetwork[@name="N1"]/default:ConnectedAP[@iedName="P2"][@apUuid = ${iedNamed('P2')}/default:AccessPoint/@uuid]`,
					`//default:SubNetwork[@name="N2"]/default:ConnectedAP[@iedName="P2"]/default:GSE[@cbName="gcb1"]`,
					`//default:SubNetwork[@name="N1"]/default:ConnectedAP[@iedName="P9"]`,
				],
				unexpectedQueries: [
					'(//default:SubNetwork[@name="N1"])[2]',
					'//default:SubNetwork[@name="N2"]/default:ConnectedAP[@iedName!="P2"]',
					'//default:ConnectedAP[@iedName="P2"]/default:Address',
				],
			},
		// P2 into the other document
		// the target holds GGIO_T (equal to P2's), and lacks LGOS_T and ORG_T
		'P2 into the other document → GGIO_T reused, LGOS_T and its types imported once': {
			sourceXml: iedsXml,
			targetXml: anotherXml,
			expectedQueries: [
				`${iedNamed('P2')}//default:LN[@lnType="GGIO_T"]`,
				`${iedNamed('P2')}//default:LN[@lnType="LGOS_T"]`,
				'//default:LNodeType[@id="LGOS_T"]',
				'//default:DOType[@id="ORG_T"]',
			],
			unexpectedQueries: [
				'(//default:LNodeType[@id="GGIO_T"])[2]',
				'//default:LNodeType[@id="GGIO_T_1"]',
				'(//default:LNodeType[@id="LGOS_T"])[2]',
				'(//default:DOType[@id="ORG_T"])[2]',
			],
		},
	}

	async function act({
		source,
		target,
	}: SclTest.ActParams<AnotherCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		await expect(
			applyCopyFrom({ target, sourceQuery: source.query, copy: P2_FROM_SOURCE }),
		).resolves.toBe('committed')
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// The links of the copy with IEDs the target holds are the group's to decide; those with IEDs it lacks are dropped to the
// internal address and told.
describe('ied copy from another document - the links, reported', () => {
	const testCases: SclTest.TestCases<AnotherCase> = {
		// P2 into the other document
		'P2 into the other document → a group for the input from P9 (held there) alone; the input from P8 (absent) reduced with a warning, in no group':
			{
				sourceXml: iedsXml,
				targetXml: anotherXml,
			},
	}

	async function act({ source, target }: SclTest.ActParams<AnotherCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const reported = reportCopyFrom({
			target,
			sourceQuery: source.query,
			copy: P2_FROM_SOURCE,
		}).then(function summarize(report: DiffReport) {
			return {
				rows: referenceRows(report).map(
					(row) => `${row.holder.tagName} ${row.effect} -> ${row.target.tagName}`,
				),
				warnings: warningCodes(report).filter((code) => code === 'input-unbound'),
			}
		})
		await expect(reported).resolves.toEqual({
			rows: ['ExtRef cleared -> GSEControl'],
			warnings: ['input-unbound'],
		})
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// The input from the IED the target lacks is written without its source; the one from P9 follows the group's decision.
describe('ied copy from another document - the links, written', () => {
	type DecidedCase = AnotherCase & { families: Readonly<Record<string, 'accept' | 'skip'>> }

	const testCases: SclTest.TestCases<DecidedCase> = {
		// P2 into the other document, nothing decided
		'P2 into the other document, nothing decided → both inputs kept without their source, P9’s gcb9 lists nobody':
			{
				sourceXml: iedsXml,
				targetXml: anotherXml,
				families: {},
				expectedQueries: [
					`${iedNamed('P2')}//default:ExtRef[@intAddr="in9"][not(@iedName)]`,
					`${iedNamed('P2')}//default:ExtRef[@intAddr="in8"][not(@iedName)]`,
				],
				unexpectedQueries: [`${iedNamed('P9')}//default:IEDName`],
			},
		// P2 into the other document, inputs kept
		'P2 into the other document, inputs kept → the input from P9 as written, P9’s gcb9 lists P2, the one from P8 still without its source':
			{
				sourceXml: iedsXml,
				targetXml: anotherXml,
				families: { input: 'accept' },
				expectedQueries: [
					`${iedNamed('P2')}//default:ExtRef[@intAddr="in9"][@iedName="P9"][@srcCBName="gcb9"]`,
					`${iedNamed('P9')}//default:GSEControl[@name="gcb9"]/default:IEDName[.="P2"]`,
					`${iedNamed('P2')}//default:ExtRef[@intAddr="in8"][not(@iedName)]`,
				],
			},
	}

	async function act({
		testCase,
		source,
		target,
	}: SclTest.ActParams<DecidedCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		await expect(
			applyCopyFrom({
				target,
				sourceQuery: source.query,
				copy: P2_FROM_SOURCE,
				decide: decideFamilies(testCase.families),
			}),
		).resolves.toBe('committed')
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})
