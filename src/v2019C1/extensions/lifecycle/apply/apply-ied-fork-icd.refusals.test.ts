import currentVersion1 from '../integration/ied/fixtures/icd-p1-current-edition-version-1-naming-its-file-and-every-element.xml?raw'
import currentVersion2 from '../integration/ied/fixtures/icd-p1-current-edition-version-2-gaining-lphd1-a-faster-bus-and-another-address.xml?raw'
import currentOtherFile from '../integration/ied/fixtures/icd-p1-current-edition-version-2-of-another-file.xml?raw'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import { openIcdFork } from '@/v2019C1/extensions/lifecycle/layers/ied/icd-fork.test-helpers'
import { runSclTestCases } from '@/v2019C1/test'

import type { IcdFork } from '@/v2019C1/extensions/lifecycle/layers/ied/icd-fork.test-helpers.types'
import type { SclTest } from '@/v2019C1/test'

type RefusalCase = SclTest.BaseXmlTestCase & {
	/** The other file. */
	otherXml: string
	/** The key of the refusal, and its reason when it has one. */
	expected: { key: string; reason?: string }
}

/** The error key and reason of what a call is refused with; `undefined` when it is not. */
async function refusalOf(
	call: () => Promise<unknown>,
): Promise<RefusalCase['expected'] | undefined> {
	return call().then(
		() => undefined,
		(error: unknown) => {
			const refused = toDialecteError(error)
			if (!refused) throw error
			const reason = (refused.meta as { reason?: string } | undefined)?.reason
			return { key: refused.key, ...(reason ? { reason } : {}) }
		},
	)
}

function placing(fork: IcdFork) {
	return {
		verb: 'ied',
		scenario: 'instantiate',
		sourceQuery: fork.sourceQuery,
		ref: fork.ref,
		anchor: fork.anchor,
	} as const
}

// the open ICD holds its IED, an ICD holds exactly one
const placedIntoTheIcd: SclTest.TestCases<RefusalCase> = {
	'the IED of another ICD placed into the open ICD → refused OPTION_NOT_AVAILABLE': {
		sourceXml: currentVersion1,
		otherXml: currentOtherFile,
		expected: { key: 'OPTION_NOT_AVAILABLE', reason: 'target-holds-one-ied' },
	},
}

describe('query.lifecycle.report - an IED placed into an open ICD that holds its IED', () => {
	async function act({ project, testCase }: SclTest.ActParams<RefusalCase>): Promise<void> {
		const fork = await openIcdFork({
			project,
			openXml: testCase.sourceXml,
			otherXml: testCase.otherXml,
		})
		const refused = await refusalOf(() => fork.open.query.lifecycle.report(placing(fork)))
		expect(refused).toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases: placedIntoTheIcd, act })
})

describe('tx.lifecycle.apply - an IED placed into an open ICD that holds its IED', () => {
	async function act({ project, testCase }: SclTest.ActParams<RefusalCase>): Promise<void> {
		const fork = await openIcdFork({
			project,
			openXml: testCase.sourceXml,
			otherXml: testCase.otherXml,
		})
		// a report of the same IED as a fork, handed to an apply that places it as a new one
		const report = await fork.open.query.lifecycle.report({
			...placing(fork),
			scenario: 'fork',
			targetInstance: fork.targetInstance,
		})
		const refused = await refusalOf(() =>
			fork.open.transaction(async function applyPlacement(tx) {
				await tx.lifecycle.apply({ ...placing(fork), report })
			}),
		)
		expect(refused).toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases: placedIntoTheIcdAsAFork, act })
})

describe('tx.lifecycle.instantiate.ied - an IED placed into an open ICD that holds its IED', () => {
	async function act({ project, testCase }: SclTest.ActParams<RefusalCase>): Promise<void> {
		const fork = await openIcdFork({
			project,
			openXml: testCase.sourceXml,
			otherXml: testCase.otherXml,
		})
		const refused = await refusalOf(() =>
			fork.open.transaction(async function placeTheIed(tx) {
				await tx.lifecycle.instantiate.ied({
					sourceQuery: fork.sourceQuery,
					iedRef: fork.ref,
					anchor: fork.anchor,
					fileType: 'ICD',
					scenario: 'instantiate',
				})
			}),
		)
		expect(refused).toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases: placedIntoTheIcd, act })
})

const placedIntoTheIcdAsAFork: SclTest.TestCases<RefusalCase> = {
	'a report of the IED as a fork, applied as a placement into the open ICD → refused REPORT_TARGET_MISMATCH (no report of a placement exists to apply)':
		{
			sourceXml: currentVersion1,
			otherXml: currentVersion2,
			expected: { key: 'REPORT_TARGET_MISMATCH' },
		},
}

// every change to be decided: the report names every group as waiting, one left undecided is refused
const everyChangeDecided: SclTest.TestCases<RefusalCase> = {
	// version 2 gains LPHD1, a faster bus and another address: three groups
	'one group left out of the decisions → refused DECISION_REQUIRED, nothing written': {
		sourceXml: currentVersion1,
		otherXml: currentVersion2,
		expected: { key: 'DECISION_REQUIRED' },
	},
}

/** The fork's report under `every-change`, and the decisions of all but one of its groups. */
async function reportLeavingOneOut(fork: IcdFork) {
	const lifecycle = {
		verb: 'ied',
		scenario: 'fork',
		sourceQuery: fork.sourceQuery,
		ref: fork.ref,
		anchor: fork.anchor,
		targetInstance: fork.targetInstance,
		decisionPolicy: 'every-change',
	} as const
	const report = await fork.open.query.lifecycle.report(lifecycle)
	const groups = report.instances.flatMap((instance) => instance.groups)
	const decisions = new Map(groups.slice(1).map((group) => [group.id, 'accept'] as const))
	return { lifecycle, report, decisions }
}

describe('tx.lifecycle.apply - a fork on an open ICD under every-change, a group left out', () => {
	async function act({ project, testCase }: SclTest.ActParams<RefusalCase>): Promise<void> {
		const fork = await openIcdFork({
			project,
			openXml: testCase.sourceXml,
			otherXml: testCase.otherXml,
		})
		const { lifecycle, report, decisions } = await reportLeavingOneOut(fork)
		const refused = await refusalOf(() =>
			fork.open.transaction(async function applyLeavingOneOut(tx) {
				await tx.lifecycle.apply({ ...lifecycle, report, resolution: { decisions } })
			}),
		)
		expect(refused).toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases: everyChangeDecided, act })
})

describe('tx.lifecycle.update.ied - a fork on an open ICD under every-change, a group left out', () => {
	async function act({ project, testCase }: SclTest.ActParams<RefusalCase>): Promise<void> {
		const fork = await openIcdFork({
			project,
			openXml: testCase.sourceXml,
			otherXml: testCase.otherXml,
		})
		const { report, decisions } = await reportLeavingOneOut(fork)
		const refused = await refusalOf(() =>
			fork.open.transaction(async function updateLeavingOneOut(tx) {
				await tx.lifecycle.update.ied({
					sourceQuery: fork.sourceQuery,
					iedRef: fork.ref,
					anchor: fork.anchor,
					fileType: 'ICD',
					scenario: 'fork',
					targetInstance: fork.targetInstance,
					report,
					decisions,
				})
			}),
		)
		expect(refused).toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases: everyChangeDecided, act })
})
