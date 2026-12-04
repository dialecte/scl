import iidBound from './fixtures/iid-p1-bound-to-q-of-the-project-and-to-x-of-another.xml?raw'
import iidWithInputLeftOut from './fixtures/iid-p1-with-a-system-input-from-x-carrying-a-uuid.xml?raw'
import iidWithMinRequested from './fixtures/iid-p1-with-its-min-requested-scd-file.xml?raw'
import projectEmpty from './fixtures/project-p-empty.xml?raw'
import projectOnW1WithSubNetworkUuid from './fixtures/project-p-on-w1-whose-z-holds-the-uuid-of-the-iid-subnetwork.xml?raw'
import projectWithInputUuid from './fixtures/project-p-whose-z-holds-the-uuid-of-the-iid-input-left-out.xml?raw'
import { importSource, onlyIed, projectRoot } from './ied-placement-test-steps'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { GroupDecision } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'

const IID_FILE_NAME = 'P1.iid'

// What the project holds is checked against what the placement of an IID's IED writes only: a uuid of an input its cut
// leaves out, or of a subnetwork that lands on the project's subnetwork of its name, is no clash. The IED placed is the
// project's own, offered as an IID export.
describe('tx.lifecycle.instantiate.ied - an IID placed beside uuids of what it does not write', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		// iidWithInputLeftOut: P1 (fix right, owner Other) whose LN0 input from X (no intAddr) carries uuid a...0046
		// projectWithInputUuid: Z's LN0 carrying a...0046
		'the project holds the uuid of an input the cut leaves out → placed without it': {
			sourceXml: iidWithInputLeftOut,
			targetXml: projectWithInputUuid,
			expectedQueries: [
				'/default:SCL[count(default:IED)=2]/default:IED[@name="P1"][not(@engRight)][not(@owner)]//default:LN0[not(default:Inputs)]',
			],
		},
		// iidBound: P1 on W1 (uuid a...0002); projectOnW1WithSubNetworkUuid: the project's W1 (b...0002), Z's LN0 carrying a...0002
		'the project holds the uuid of the subnetwork landing on its own of that name → placed on the project W1':
			{
				sourceXml: iidBound,
				targetXml: projectOnW1WithSubNetworkUuid,
				expectedQueries: [
					'/default:SCL/default:Communication[count(default:SubNetwork)=1]/default:SubNetwork[@uuid="b0000000-0000-4000-8000-000000000002"]/default:ConnectedAP[@iedName="P1"]',
				],
			},
	}

	async function act({
		project,
		target,
		testCase,
	}: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		const sourceQuery = await importSource({
			project,
			xml: testCase.sourceXml,
			fileName: IID_FILE_NAME,
		})
		const iedRef = await onlyIed({ sourceQuery })
		const anchor = await projectRoot(target.query)
		const placed = await target.transaction(async function placeIid(tx) {
			return tx.lifecycle.instantiate.ied({
				sourceQuery,
				iedRef,
				anchor,
				fileType: 'IID',
				scenario: 'fork',
			})
		})
		// the project's own IED: an IID of it is offered
		const options = await target.query.lifecycle.exportOptions({ iedRef: placed.iedRef })
		expect(options.find((option) => option.fileType === 'IID')).toEqual({
			fileType: 'IID',
			offered: true,
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

type DecidedCase = SclTest.BaseXmlTestCase & {
	decision: GroupDecision
}

// The IED group of an IID's placement decided: accepted, the IED keeps the project files its IID records it needs
// (`MinRequestedSCDFiles`); skipped, nothing is written.
describe('tx.lifecycle.apply - the IED group of an IID decided', () => {
	const testCases: SclTest.TestCases<DecidedCase> = {
		// iidWithMinRequested: P1 recording the SCD f...0007 of its project Other
		'accepted → placed, the SCD its IID requires kept': {
			sourceXml: iidWithMinRequested,
			targetXml: projectEmpty,
			decision: 'accept',
			expectedQueries: [
				'/default:SCL/default:IED[@name="P1"]/default:MinRequestedSCDFiles/default:MinRequestedSCDFile[@fileUuid="f0000000-0000-4000-8000-000000000007"]',
			],
		},
		// iidWithMinRequested: P1 recording the SCD f...0007 of its project Other
		'skipped → nothing written': {
			sourceXml: iidWithMinRequested,
			targetXml: projectEmpty,
			decision: 'skip',
			expectedQueries: [
				'/default:SCL[not(default:IED)][count(default:DataTypeTemplates/default:LNodeType)=1]',
			],
		},
	}

	async function act({
		project,
		target,
		testCase,
	}: SclTest.ActParams<DecidedCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		const sourceQuery = await importSource({
			project,
			xml: testCase.sourceXml,
			fileName: IID_FILE_NAME,
		})
		const lifecycle = {
			verb: 'ied',
			sourceQuery,
			ref: await onlyIed({ sourceQuery }),
			anchor: await projectRoot(target.query),
			scenario: 'fork',
		} as const
		const report = await target.query.lifecycle.report(lifecycle)
		const [iedGroup] = report.instances.flatMap((instance) => instance.groups)
		if (!iedGroup) throw new Error('the report lists no IED group')
		await target.transaction(async function applyIid(tx) {
			await tx.lifecycle.apply({
				...lifecycle,
				report,
				resolution: { decisions: new Map([[iedGroup.id, testCase.decision]]) },
			})
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})
