import {
	holderWithoutEntries,
	entryNotOf,
	entryOf,
	holdingEntries,
} from './__tests__/other-project-entries-helpers'
import {
	FOURTH_PROJECT_UUID,
	IEDS_TO_COPY_PROJECT_UUID,
	SOURCE_PROJECT_UUID,
	TARGET_PROJECT_UUID,
	THIRD_PROJECT_UUID,
} from './__tests__/other-project-entries-helpers.constants'
import { applyCopy, applyCopyFrom, reportCopyFrom } from './copy-helpers'
import anotherXml from './fixtures/another-scd-of-the-project.xml?raw'
import iedsXml from './fixtures/ieds-to-copy.scd.xml?raw'
import ownAndThirdXml from './fixtures/other-project-entries/a-source-listing-its-own-project-and-a-third.scd.xml?raw'
import noConfigurationXml from './fixtures/other-project-entries/a-source-listing-its-own-project-and-holding-no-configuration.scd.xml?raw'
import fixedXml from './fixtures/other-project-entries/a-source-listing-its-own-project-with-the-fix-engineering-right.scd.xml?raw'
import targetAndForeignXml from './fixtures/other-project-entries/a-source-listing-the-targets-project-and-another.scd.xml?raw'
import twoForeignXml from './fixtures/other-project-entries/a-source-listing-two-other-projects.scd.xml?raw'
import { iedCopyOf, iedNamed, reportNodes } from './ied-copy-helpers'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { IedCopyCase } from './copy-helpers.types'
import type { SclTest } from '@/v2019C1/test'

// An IED copied leaves out the entries of its source's MinRequestedSCDFiles naming another project's file: every entry
// whose fileUuid is not the Header uuid of the project it is pasted into, and a holder left with no entry. The target's
// own entry is not the copy's to write: it is there only when the after-created sync stages it.
// ieds-to-copy.scd.xml: Header …029; P2 lists …029. The other-project-entries sources: Header …100; G1 (with a data set
// but for the fixtures said otherwise) lists the entries each file name tells. another-scd-of-the-project.xml: Header …070.

const TARGET_ROOT = { tagName: 'SCL', id: 'target' } as const
const G1_BESIDE_ITSELF = iedCopyOf('g1')
const G1_INTO_TARGET: IedCopyCase = { ...G1_BESIDE_ITSELF, anchor: TARGET_ROOT }
const P2_INTO_TARGET: IedCopyCase = { ...iedCopyOf('p2'), anchor: TARGET_ROOT }

type EntriesCase = SclTest.BaseXmlTestCase & { copy: IedCopyCase }

describe('ied copy - the entries of other projects left out', () => {
	const testCases: SclTest.TestCases<EntriesCase> = {
		// P2 lists the project's own file
		'P2 beside itself → the project’s own entry kept, the only one': {
			sourceXml: iedsXml,
			copy: iedCopyOf('p2'),
			expectedQueries: [
				entryOf({ iedName: 'P2_1', fileUuid: IEDS_TO_COPY_PROJECT_UUID }),
				holdingEntries({ iedName: 'P2_1', count: 1 }),
			],
		},
		// G1 is a gateway: it lists the project's file and a third project's
		'G1 beside itself, listing the project’s file and a third project’s → the project’s entry kept, the third project’s left out':
			{
				sourceXml: ownAndThirdXml,
				copy: G1_BESIDE_ITSELF,
				expectedQueries: [
					entryOf({ iedName: 'G1_1', fileUuid: SOURCE_PROJECT_UUID }),
					holdingEntries({ iedName: 'G1_1', count: 1 }),
				],
				unexpectedQueries: [entryOf({ iedName: 'G1_1', fileUuid: THIRD_PROJECT_UUID })],
			},
		// P2 lists the source project's file and has configuration the sync stages the target's entry for
		'P2 into another document → the source project’s entry left out, one entry: the target’s': {
			sourceXml: iedsXml,
			targetXml: anotherXml,
			copy: P2_INTO_TARGET,
			expectedQueries: [
				entryOf({ iedName: 'P2', fileUuid: TARGET_PROJECT_UUID }),
				holdingEntries({ iedName: 'P2', count: 1 }),
			],
			unexpectedQueries: [entryOf({ iedName: 'P2', fileUuid: IEDS_TO_COPY_PROJECT_UUID })],
		},
		// G1 lists two projects, neither the source's nor the target's
		'G1 into another document, listing two other projects → both entries left out': {
			sourceXml: twoForeignXml,
			targetXml: anotherXml,
			copy: G1_INTO_TARGET,
			expectedQueries: [iedNamed('G1')],
			unexpectedQueries: [
				entryOf({ iedName: 'G1', fileUuid: THIRD_PROJECT_UUID }),
				entryOf({ iedName: 'G1', fileUuid: FOURTH_PROJECT_UUID }),
			],
		},
		// G1 holds no data set, control block, input nor address: the sync stages nothing for it today
		'G1 into another document, holding no configuration → no entry of another project, no empty holder':
			{
				sourceXml: noConfigurationXml,
				targetXml: anotherXml,
				copy: G1_INTO_TARGET,
				expectedQueries: [iedNamed('G1')],
				unexpectedQueries: [
					entryNotOf({ iedName: 'G1', fileUuid: TARGET_PROJECT_UUID }),
					holderWithoutEntries({ iedName: 'G1' }),
				],
			},
		// G1 holds the fix engineering right: the sync's guard drops the entry it would stage
		'G1 into another document, with the fix engineering right → no entry of another project, no empty holder':
			{
				sourceXml: fixedXml,
				targetXml: anotherXml,
				copy: G1_INTO_TARGET,
				expectedQueries: [iedNamed('G1')],
				unexpectedQueries: [
					entryNotOf({ iedName: 'G1', fileUuid: TARGET_PROJECT_UUID }),
					holderWithoutEntries({ iedName: 'G1' }),
				],
			},
		// G1 already lists the target's file beside the source project's
		'G1 into another document, listing the target’s file beside another’s → the target’s entry kept, the other left out':
			{
				sourceXml: targetAndForeignXml,
				targetXml: anotherXml,
				copy: G1_INTO_TARGET,
				expectedQueries: [
					entryOf({ iedName: 'G1', fileUuid: TARGET_PROJECT_UUID }),
					holdingEntries({ iedName: 'G1', count: 1 }),
				],
				unexpectedQueries: [entryOf({ iedName: 'G1', fileUuid: SOURCE_PROJECT_UUID })],
			},
	}

	async function act({
		testCase,
		source,
		target,
	}: SclTest.ActParams<EntriesCase>): Promise<SclTest.ActResult> {
		const committed = target
			? applyCopyFrom({ target, sourceQuery: source.query, copy: testCase.copy })
			: applyCopy({ document: source, copy: testCase.copy })
		await expect(committed).resolves.toBe('committed')
		return { assertOn: target ? 'target' : 'source' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// What the copy leaves out is no part of the report: the apply and the report read the one plan.
describe('ied copy - the entries of other projects left out, reported', () => {
	const testCases: SclTest.TestCases<EntriesCase> = {
		// G1 lists two other projects: its holder and entries are what the report must not list
		'G1 into another document, listing two other projects → the report lists no entry and no holder of entries':
			{
				sourceXml: twoForeignXml,
				targetXml: anotherXml,
				copy: G1_INTO_TARGET,
			},
	}

	async function act({ testCase, source, target }: SclTest.ActParams<EntriesCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const listed = reportCopyFrom({ target, sourceQuery: source.query, copy: testCase.copy }).then(
			(report) =>
				reportNodes(report)
					.filter((node) => node.tagName.startsWith('MinRequestedSCDFile'))
					.map((node) => node.tagName),
		)
		await expect(listed).resolves.toEqual([])
	}

	runSclTestCases.withoutExport({ testCases, act })
})
