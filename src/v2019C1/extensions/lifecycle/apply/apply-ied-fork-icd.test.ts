import oldVersion1 from '../integration/ied/fixtures/icd-p1-2007-b-4-version-1.xml?raw'
import oldVersion2 from '../integration/ied/fixtures/icd-p1-2007-b-4-version-2-gaining-lphd1-and-a-faster-bus.xml?raw'
import currentVersion1 from '../integration/ied/fixtures/icd-p1-current-edition-version-1-naming-its-file-and-every-element.xml?raw'
import currentVersion2 from '../integration/ied/fixtures/icd-p1-current-edition-version-2-gaining-lphd1-a-faster-bus-and-another-address.xml?raw'
import currentNamingOnlyItsIed from '../integration/ied/fixtures/icd-p1-current-edition-version-2-naming-only-its-file-and-its-ied.xml?raw'
import currentOtherFile from '../integration/ied/fixtures/icd-p1-current-edition-version-2-of-another-file.xml?raw'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import { openIcdFork } from '@/v2019C1/extensions/lifecycle/layers/ied/icd-fork.test-helpers'
import { runSclTestCases } from '@/v2019C1/test'

import type { DecisionGroup, DecisionMap } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { IcdFork } from '@/v2019C1/extensions/lifecycle/layers/ied/icd-fork.test-helpers.types'
import type { SclTest } from '@/v2019C1/test'

type IcdApplyCase = SclTest.BaseXmlTestCase & {
	/** The other version of the open ICD. */
	otherXml: string
	/** What decides each group of the report; absent: the update is written without a report. */
	action?: 'accept' | 'skip'
}

// v2 gains LPHD1, the bus becomes 100 Mb/s and the address 10.0.0.2.
describe('tx.lifecycle.apply - a fork of another version of the open ICD', () => {
	const testCases: SclTest.TestCases<IcdApplyCase> = {
		'every group accepted → LPHD1, the bus and the address are v2’s, one SubNetwork and one ConnectedAP on the open access point, the Header unchanged':
			{
				sourceXml: currentVersion1,
				otherXml: currentVersion2,
				action: 'accept',
				expectedQueries: [
					'//default:LN[@lnClass="LPHD"][@uuid="b0000000-0000-4000-8000-000000000005"]',
					'//default:SubNetwork[@name="W1"]/default:BitRate[.="100"]',
					'//default:ConnectedAP/default:Address/default:P[@type="IP"][.="10.0.0.2"]',
					'/default:SCL[count(default:Communication/default:SubNetwork) = 1]',
					'//default:ConnectedAP[@apUuid="b0000000-0000-4000-8000-000000000002"]',
					'/default:SCL/default:Header[@uuid="f0000000-0000-4000-8000-000000000001"][@version="1"][@revision="A"]',
				],
				unexpectedQueries: ['//default:SclFileReference'],
			},
		'every group skipped → v1 unchanged': {
			sourceXml: currentVersion1,
			otherXml: currentVersion2,
			action: 'skip',
			expectedQueries: [
				'//default:SubNetwork[@name="W1"]/default:BitRate[.="10"]',
				'//default:ConnectedAP/default:Address/default:P[@type="IP"][.="10.0.0.1"]',
			],
			unexpectedQueries: ['//default:LN[@lnClass="LPHD"]'],
		},
		'v2 naming only its file and its IED → the open access point’s uuid kept by the connection': {
			sourceXml: currentVersion1,
			otherXml: currentNamingOnlyItsIed,
			action: 'accept',
			expectedQueries: [
				'//default:LN[@lnClass="LPHD"]',
				'//default:SubNetwork[@name="W1"]/default:BitRate[.="100"]',
				'//default:ConnectedAP[@apUuid="b0000000-0000-4000-8000-000000000002"]',
			],
		},
	}

	async function act({
		project,
		testCase,
	}: SclTest.ActParams<IcdApplyCase>): Promise<SclTest.ActResult> {
		const fork = await openIcdFork({
			project,
			openXml: testCase.sourceXml,
			otherXml: testCase.otherXml,
		})
		const refused = await applyFork({ fork, action: testCase.action }).then(
			() => undefined,
			(error: unknown) => toDialecteError(error)?.key ?? String(error),
		)
		expect(refused).toBeUndefined()
		return { assertOn: 'custom', xmlString: await fork.open.query.getSnapshot({ as: 'xml' }) }
	}

	runSclTestCases.withExport({ testCases, act })
})

describe('tx.lifecycle.update.ied - a fork of another version of the open ICD', () => {
	const testCases: SclTest.TestCases<IcdApplyCase> = {
		'no uuid, no report → one IED, one SubNetwork, one ConnectedAP, v2’s LPHD1 and bus': {
			sourceXml: oldVersion1,
			otherXml: oldVersion2,
			expectedQueries: [
				'/default:SCL[count(default:IED) = 1]',
				'/default:SCL[count(default:Communication/default:SubNetwork) = 1]',
				'//default:SubNetwork[count(default:ConnectedAP) = 1]/default:ConnectedAP[@iedName="TEMPLATE"]',
				'//default:LN[@lnClass="LPHD"]',
				'//default:BitRate[.="100"]',
			],
		},
		// the other version names only its Header and its IED: its access point's uuid is minted, the connection names the open one
		'v2 naming only its file and its IED, no report → the connection keeps the open access point’s uuid':
			{
				sourceXml: currentVersion1,
				otherXml: currentNamingOnlyItsIed,
				expectedQueries: [
					'//default:LN[@lnClass="LPHD"]',
					'//default:SubNetwork[@name="W1"]/default:BitRate[.="100"]',
					'/default:SCL[count(default:Communication/default:SubNetwork/default:ConnectedAP) = 1]',
					'//default:ConnectedAP[@apUuid="b0000000-0000-4000-8000-000000000002"]',
				],
			},
		'the report, every group accepted → as without': {
			sourceXml: currentVersion1,
			otherXml: currentVersion2,
			action: 'accept',
			expectedQueries: [
				'//default:LN[@lnClass="LPHD"]',
				'//default:ConnectedAP/default:Address/default:P[.="10.0.0.2"]',
			],
		},
	}

	async function act({
		project,
		testCase,
	}: SclTest.ActParams<IcdApplyCase>): Promise<SclTest.ActResult> {
		const fork = await openIcdFork({
			project,
			openXml: testCase.sourceXml,
			otherXml: testCase.otherXml,
		})
		const refused = await updateByFork({ fork, action: testCase.action }).then(
			() => undefined,
			(error: unknown) => toDialecteError(error)?.key ?? String(error),
		)
		expect(refused).toBeUndefined()
		return { assertOn: 'custom', xmlString: await fork.open.query.getSnapshot({ as: 'xml' }) }
	}

	runSclTestCases.withExport({ testCases, act })
})

describe('tx.lifecycle.apply - a fork on an open ICD of a file that is not a version of it', () => {
	const testCases: SclTest.TestCases<IcdApplyCase> = {
		'another Header uuid → refused NOT_A_VERSION_OF_FILE, nothing written': {
			sourceXml: currentVersion1,
			otherXml: currentOtherFile,
		},
	}

	async function act({ project, testCase }: SclTest.ActParams<IcdApplyCase>): Promise<void> {
		const fork = await openIcdFork({
			project,
			openXml: testCase.sourceXml,
			otherXml: testCase.otherXml,
		})
		const refused = await applyFork({ fork, action: 'accept' }).then(
			() => undefined,
			(error: unknown) => toDialecteError(error)?.key,
		)
		expect(refused).toBe('NOT_A_VERSION_OF_FILE')
	}

	runSclTestCases.withoutExport({ testCases, act })
})

/** The arguments of the verbs for the fork. */
function forkOf(fork: IcdFork) {
	return {
		verb: 'ied',
		scenario: 'fork',
		sourceQuery: fork.sourceQuery,
		ref: fork.ref,
		anchor: fork.anchor,
		targetInstance: fork.targetInstance,
	} as const
}

/** Every group of the report decided the same way. */
function decide(params: {
	report: { instances: readonly { groups: readonly DecisionGroup[] }[] }
	action: 'accept' | 'skip'
}): DecisionMap {
	const groups = params.report.instances.flatMap((instance) => instance.groups)
	return new Map(groups.map((group) => [group.id, params.action] as const))
}

/** The fork reported and applied, its groups decided as `action` says (none: every group skipped). */
async function applyFork(params: { fork: IcdFork; action?: 'accept' | 'skip' }): Promise<void> {
	const { fork, action } = params
	const lifecycle = forkOf(fork)
	const report = await fork.open.query.lifecycle.report(lifecycle)
	const decisions = decide({ report, action: action ?? 'skip' })
	await fork.open.transaction(async function applyEachDecision(tx) {
		await tx.lifecycle.apply({ ...lifecycle, report, resolution: { decisions } })
	})
}

/** The update verb run for the fork: with the report and the decisions `action` gives, or with neither. */
async function updateByFork(params: { fork: IcdFork; action?: 'accept' | 'skip' }): Promise<void> {
	const { fork, action } = params
	const report = action ? await fork.open.query.lifecycle.report(forkOf(fork)) : undefined
	const decisions = report && action ? decide({ report, action }) : undefined
	await fork.open.transaction(async function updateTheIed(tx) {
		await tx.lifecycle.update.ied({
			sourceQuery: fork.sourceQuery,
			iedRef: fork.ref,
			anchor: fork.anchor,
			fileType: 'ICD',
			scenario: 'fork',
			targetInstance: fork.targetInstance,
			...(report && decisions ? { report, decisions } : {}),
		})
	})
}
