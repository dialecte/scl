import iidBindingToX from './fixtures/iid-update/iid-p1-binding-an-input-to-x.xml?raw'
import iidDroppingPtoc1 from './fixtures/iid-update/iid-p1-dropping-ptoc1.xml?raw'
import iidGainingPtoc2AndPtoc3 from './fixtures/iid-update/iid-p1-gaining-ptoc2-and-ptoc3.xml?raw'
import iidGainingPtoc2 from './fixtures/iid-update/iid-p1-gaining-ptoc2.xml?raw'
import iidOfAnotherUuid from './fixtures/iid-update/iid-p1-of-another-uuid.xml?raw'
import iidOnSubNetworkW2 from './fixtures/iid-update/iid-p1-on-subnetwork-w2.xml?raw'
import iidOnW1OtherBitRate from './fixtures/iid-update/iid-p1-on-w1-other-bitrate.xml?raw'
import iidOwnerSouthDataflow from './fixtures/iid-update/iid-p1-owner-south-dataflow.xml?raw'
import iidOwnerSouth from './fixtures/iid-update/iid-p1-owner-south.xml?raw'
import iidWithAnotherAddress from './fixtures/iid-update/iid-p1-with-another-address.xml?raw'
import iidWithoutOwner from './fixtures/iid-update/iid-p1-without-owner.xml?raw'
import projectOwnedBySouth from './fixtures/iid-update/project-north-with-p1-owned-by-south.xml?raw'
import projectNorth from './fixtures/iid-update/project-north-with-p1-sending-ptoc1-op-to-sub1.xml?raw'
import { reportOrFail } from './ied-template-base-test-steps'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import {
	importSource,
	onlyIed,
	projectRoot,
} from '@/v2019C1/extensions/lifecycle/apply/ied-placement-test-steps'
import { allGroups } from '@/v2019C1/extensions/lifecycle/engine/diff'
import { runSclTestCases } from '@/v2019C1/test'

import type { Config, Scl } from '@/v2019C1/config'
import type { DecisionPolicy } from '@/v2019C1/extensions/lifecycle/engine/decision-policy.types'
import type { DecisionMap, DiffReport } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'
import type * as Core from '@dialecte/core'

const P1: Scl.Ref<'IED'> = { tagName: 'IED', id: 'p1' }

const P1_IED = '/default:SCL/default:IED[@name="P1"][@uuid="d5000000-0000-4000-8000-000000000001"]'
const P1_LD1 = `${P1_IED}/default:AccessPoint[@name="AP1"]/default:Server/default:LDevice[@inst="LD1"]`
const W1 = '/default:SCL/default:Communication/default:SubNetwork[@name="W1"]'
const P1_ON_W1 = `${W1}/default:ConnectedAP[@iedName="P1"][@apName="AP1"]/default:Address/default:P[@type="IP"][.="10.0.0.1"]`
const SUB1_ON_W1 = `${W1}/default:ConnectedAP[@iedName="SUB1"]/default:Address/default:P[@type="IP"][.="10.0.0.3"]`

// Every element of P1 as North holds it, by its uuid.
const P1_AS_NORTH_HOLDS_IT = [
	`${P1_IED}[count(.//*[@uuid])=6]`,
	`${P1_IED}/default:AccessPoint[@uuid="d5000000-0000-4000-8000-000000000002"]/default:Server/default:LDevice[@uuid="d5000000-0000-4000-8000-000000000003"]/default:LN0[@uuid="d5000000-0000-4000-8000-000000000004"]/default:DataSet[@uuid="d5000000-0000-4000-8000-000000000005"]`,
	`${P1_LD1}/default:LN0/default:GSEControl[@uuid="d5000000-0000-4000-8000-000000000006"]`,
	`${P1_LD1}/default:LN[@lnClass="PTOC"][@inst="1"][@uuid="d5000000-0000-4000-8000-000000000007"]`,
]

/** What the report and the apply of an update of P1 from an IID are asked with. */
type IidUpdate = {
	verb: 'ied'
	scenario: 'fork'
	sourceQuery: Core.Query<Config>
	ref: Scl.Ref<'IED'>
	anchor: Scl.Ref<'SCL'>
	targetInstance: Scl.Ref<'IED'>
}

type ApplyCase = SclTest.BaseXmlTestCase & {
	decisionPolicy?: DecisionPolicy
	/** The groups of the report (`<change> <tag>`), sorted, when the case tells them. */
	expectedGroups?: string[]
}

// The update of P1 from its IID applied, every group the report lists accepted.
describe('tx.lifecycle.apply - P1 updated from its IID, every group accepted', () => {
	const testCases: SclTest.TestCases<ApplyCase> = {
		'P1 s IID of P1 s uuid gaining PTOC2 → P1 updated in place, never a second IED placed': {
			sourceXml: iidGainingPtoc2,
			targetXml: projectNorth,
			expectedGroups: ['added LN'],
			expectedQueries: [
				'/default:SCL[count(default:IED)=3][count(default:IED[@name="P1"])=1]',
				`${P1_LD1}/default:LN[@lnClass="PTOC"][@inst="2"]`,
			],
		},
		'that report under every-change, the PTOC2 group accepted → PTOC2 written under the IID s uuid, P1 keeping its name, its uuid and its IEDSourceFiles':
			{
				sourceXml: iidGainingPtoc2,
				targetXml: projectNorth,
				decisionPolicy: 'every-change',
				expectedGroups: ['added LN'],
				expectedQueries: [
					`${P1_LD1}/default:LN[@lnClass="PTOC"][@inst="2"][@uuid="a5000000-0000-4000-8000-000000000008"]`,
					`${P1_IED}/default:IEDSourceFiles[count(default:SclFileReference)=2]/default:SclFileReference[1][@fileType="ICD"][@fileName="P1.icd"]`,
					`${P1_IED}/default:IEDSourceFiles/default:SclFileReference[2][@fileType="IID"][@fileName="P1.iid"][@fileUuid="a5000000-0000-4000-8000-000000000001"][@version="1"][@revision="A"]`,
				],
			},
		'P1 s IID carrying another IED uuid, the name P1 and P1 s manufacturer and type → P1 s uuid kept':
			{
				// the IID's IED carries a5000000-...-0010
				sourceXml: iidOfAnotherUuid,
				targetXml: projectNorth,
				expectedGroups: [],
				expectedQueries: [P1_IED, '/default:SCL[count(default:IED)=3]'],
				unexpectedQueries: ['//default:IED[@uuid="a5000000-0000-4000-8000-000000000010"]'],
			},
		'P1 s IID naming the owner South and the dataflow right → P1 s owner and right unchanged': {
			sourceXml: iidOwnerSouthDataflow,
			targetXml: projectNorth,
			expectedGroups: [],
			expectedQueries: [P1_IED],
			unexpectedQueries: [
				'//default:IED[@name="P1"][@owner]',
				'//default:IED[@name="P1"][@engRight]',
			],
		},
		'P1 owned by South, its IID naming the owner South → P1 s owner unchanged': {
			sourceXml: iidOwnerSouth,
			targetXml: projectOwnedBySouth,
			expectedGroups: [],
			expectedQueries: [`${P1_IED}[@owner="South"]`],
		},
		'an IID without uuids, P1 otherwise unchanged → no group, every uuid of P1 the project s': {
			// the IID read without any uuid: its import derives them from the file's content
			sourceXml: withoutUuids(iidWithoutOwner),
			targetXml: projectNorth,
			expectedGroups: [],
			expectedQueries: P1_AS_NORTH_HOLDS_IT,
		},
		'P1 s IID with another IP address on its connection → no group for the Communication, the project s address and every other connection unchanged':
			{
				// the IID addresses P1 10.0.0.9 on W1: the change of the address is a group of its own, accepted here
				sourceXml: iidWithAnotherAddress,
				targetXml: projectNorth,
				expectedGroups: ['modified P'],
				expectedQueries: [
					`/default:SCL/default:Communication[count(default:SubNetwork)=1]/default:SubNetwork[@name="W1"][count(default:ConnectedAP)=2]`,
					`${W1}/default:ConnectedAP[@iedName="P1"][@apName="AP1"]/default:Address/default:P[@type="IP"][.="10.0.0.9"]`,
					SUB1_ON_W1,
				],
			},
		'P1 s IID connecting its access point on W1 with another bit rate → no group for the Communication, W1 s settings and P1 s one connection unchanged':
			{
				// the IID's W1 runs at 10 Mb/s, North's at 100
				sourceXml: iidOnW1OtherBitRate,
				targetXml: projectNorth,
				expectedGroups: [],
				expectedQueries: [
					`${W1}[@uuid="c5000000-0000-4000-8000-000000000001"][count(default:ConnectedAP[@iedName="P1"])=1]/default:BitRate[.="100"]`,
					P1_ON_W1,
				],
			},
		'P1 s IID binding an input to X, an IED the project lacks → the input written with its binding':
			{
				sourceXml: iidBindingToX,
				targetXml: projectNorth,
				expectedGroups: ['added Inputs'],
				expectedQueries: [
					`${P1_LD1}/default:LN0/default:Inputs/default:ExtRef[@intAddr="FromX"][@iedName="X"][@srcCBName="GCB1"]`,
				],
			},
	}

	async function act(params: SclTest.ActParams<ApplyCase>): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const lifecycle = await updateOf({ project, target, testCase })
		const report = await reportOrFail(
			target.query.lifecycle.report({ ...lifecycle, decisionPolicy: testCase.decisionPolicy }),
		)
		expect(groupLines(report)).toEqual(testCase.expectedGroups)
		expect(report.instances[0]?.rootRef?.id).toBe(P1.id)
		await target
			.transaction(async function applyTheUpdate(tx) {
				await tx.lifecycle.apply({
					...lifecycle,
					report,
					resolution: { decisions: everyGroup({ report, decision: 'accept' }) },
				})
			})
			.catch(function refused(error: unknown): never {
				return expect.fail(`the apply was refused: ${String(error)}`)
			})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// A removal the IID brings is listed with what it releases, and written once accepted.
describe('tx.lifecycle.apply - P1 s IID dropping PTOC1, the removal accepted', () => {
	const testCases: SclTest.TestCases<ApplyCase> = {
		'P1 s IID dropping PTOC1 → the removal s side effects naming the bay LNode bound to it; at the commit PTOC1 and its entry gone, the LNode released':
			{
				sourceXml: iidDroppingPtoc1,
				targetXml: projectNorth,
				expectedQueries: [
					'/default:SCL/default:Substation/default:VoltageLevel/default:Bay[@name="BAY1"]/default:LNode[@lnClass="PTOC"][@iedName="None"][not(@lnUuid)]',
					`${P1_LD1}/default:LN0/default:DataSet[@name="DS1"][count(default:FCDA)=1]`,
				],
				unexpectedQueries: [
					`${P1_LD1}/default:LN[@lnClass="PTOC"]`,
					'//default:IED[@name="P1"]//default:FCDA[@lnClass="PTOC"]',
				],
			},
	}

	async function act(params: SclTest.ActParams<ApplyCase>): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const lifecycle = await updateOf({ project, target, testCase })
		const report = await reportOrFail(target.query.lifecycle.report(lifecycle))
		const removal = allGroups(report).find((group) => group.primary.instanceRef?.id === 'p1-ptoc1')
		expect(removal?.sideEffects?.map((effect) => effect.element)).toContainEqual({
			tagName: 'LNode',
			id: 'bay1-ptoc1',
		})
		await target
			.transaction(async function applyTheUpdate(tx) {
				await tx.lifecycle.apply({
					...lifecycle,
					report,
					resolution: { decisions: everyGroup({ report, decision: 'accept' }) },
				})
			})
			.catch(function refused(error: unknown): never {
				return expect.fail(`the apply was refused: ${String(error)}`)
			})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// Under every-change no group is a default: an apply naming none of them writes nothing.
describe('tx.lifecycle.apply - P1 s IID gaining PTOC2 under every-change, no decision', () => {
	const testCases: SclTest.TestCases<ApplyCase> = {
		'that every-change report applied with no decision for the PTOC2 group → refused DECISION_REQUIRED, nothing written':
			{
				sourceXml: iidGainingPtoc2,
				targetXml: projectNorth,
				decisionPolicy: 'every-change',
				expectedGroups: ['added LN'],
				expectedQueries: [P1_IED],
				unexpectedQueries: [`${P1_LD1}/default:LN[@lnClass="PTOC"][@inst="2"]`],
			},
	}

	async function act(params: SclTest.ActParams<ApplyCase>): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const lifecycle = await updateOf({ project, target, testCase })
		const report = await reportOrFail(
			target.query.lifecycle.report({ ...lifecycle, decisionPolicy: testCase.decisionPolicy }),
		)
		expect(groupLines(report)).toEqual(testCase.expectedGroups)
		const refused = await target
			.transaction(async function applyTheUpdate(tx) {
				await tx.lifecycle.apply({ ...lifecycle, report, resolution: { decisions: new Map() } })
			})
			.then(
				() => undefined,
				(error: unknown) => toDialecteError(error)?.key,
			)
		expect(refused).toBe('DECISION_REQUIRED')
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// Each group is decided on its own: the group accepted is written, the group skipped is not.
describe('tx.lifecycle.apply - P1 s IID gaining PTOC2 and PTOC3, one accepted, one skipped', () => {
	const testCases: SclTest.TestCases<ApplyCase> = {
		'P1 s IID gaining PTOC2 and PTOC3 under every-change, PTOC2 s group accepted and PTOC3 s skipped → PTOC2 written, PTOC3 not':
			{
				sourceXml: iidGainingPtoc2AndPtoc3,
				targetXml: projectNorth,
				decisionPolicy: 'every-change',
				expectedGroups: ['added LN', 'added LN'],
				expectedQueries: [`${P1_LD1}/default:LN[@lnClass="PTOC"][@inst="2"]`],
				unexpectedQueries: [`${P1_LD1}/default:LN[@lnClass="PTOC"][@inst="3"]`],
			},
	}

	async function act(params: SclTest.ActParams<ApplyCase>): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const lifecycle = await updateOf({ project, target, testCase })
		const report = await reportOrFail(
			target.query.lifecycle.report({ ...lifecycle, decisionPolicy: testCase.decisionPolicy }),
		)
		expect(groupLines(report)).toEqual(testCase.expectedGroups)
		const decisions = await acceptingPtoc2Only({ report, sourceQuery: lifecycle.sourceQuery })
		await target
			.transaction(async function applyTheUpdate(tx) {
				await tx.lifecycle.apply({ ...lifecycle, report, resolution: { decisions } })
			})
			.catch(function refused(error: unknown): never {
				return expect.fail(`the apply was refused: ${String(error)}`)
			})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// A connection of P1's access point on a SubNetwork the project lacks lands on P1's connection of that access point: the
// SubNetwork is not written and no group lists it (P1 itself is unchanged).
describe('tx.lifecycle.apply - P1 s IID connecting its access point on a SubNetwork W2 the project lacks', () => {
	const testCases: SclTest.TestCases<ApplyCase> = {
		'P1 s IID connecting its access point on a SubNetwork W2 the project lacks, P1 s own attributes as the project s → no group, needsDecisions false, and after apply one SubNetwork W1 holding one connection of P1, no W2':
			{
				sourceXml: iidOnSubNetworkW2,
				targetXml: projectNorth,
				decisionPolicy: 'every-change',
				expectedGroups: [],
				// the IID's connection of AP1 lands on P1's connection on W1: W2 is not written
				expectedQueries: [
					`/default:SCL/default:Communication[count(default:SubNetwork)=1]/default:SubNetwork[@name="W1"][count(default:ConnectedAP[@iedName="P1"])=1]`,
					P1_ON_W1,
				],
				unexpectedQueries: ['//default:SubNetwork[@name="W2"]'],
			},
	}

	async function act(params: SclTest.ActParams<ApplyCase>): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const lifecycle = await updateOf({ project, target, testCase })
		const report = await reportOrFail(
			target.query.lifecycle.report({ ...lifecycle, decisionPolicy: testCase.decisionPolicy }),
		)
		expect({ groups: groupLines(report), needsDecisions: report.needsDecisions }).toEqual({
			groups: testCase.expectedGroups,
			needsDecisions: false,
		})
		await target
			.transaction(async function applyTheUpdate(tx) {
				await tx.lifecycle.apply({ ...lifecycle, report, resolution: { decisions: new Map() } })
			})
			.catch(function refused(error: unknown): never {
				return expect.fail(`the apply was refused: ${String(error)}`)
			})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

/** What the report and the apply of the update of P1 from the case's IID are asked with. */
async function updateOf(params: {
	project: SclTest.ActParams<ApplyCase>['project']
	target: NonNullable<SclTest.ActParams<ApplyCase>['target']>
	testCase: ApplyCase
}): Promise<IidUpdate> {
	const { project, target, testCase } = params
	const sourceQuery = await importSource({ project, xml: testCase.sourceXml, fileName: 'P1.iid' })
	const ref = await onlyIed({ sourceQuery })
	const anchor = await projectRoot(target.query)
	return { verb: 'ied', scenario: 'fork', sourceQuery, ref, anchor, targetInstance: P1 }
}

/** The IID as a file without uuids would give it: every element uuid and every uuid naming an element left out. */
function withoutUuids(xml: string): string {
	return xml.replaceAll(/ (uuid|lnUuid|apUuid|srcCBUuid)="[^"]*"/g, '')
}

/** Each group of the report as `<change> <tag>`, sorted. */
function groupLines(report: DiffReport): string[] {
	return allGroups(report)
		.map((group) => `${group.change} ${group.primary.tagName}`)
		.sort()
}

/** One decision for every group of the report. */
function everyGroup(params: { report: DiffReport; decision: 'accept' | 'skip' }): DecisionMap {
	return new Map(allGroups(params.report).map((group) => [group.id, params.decision]))
}

/** Each group accepted when it adds PTOC2 of the IID, skipped otherwise. */
async function acceptingPtoc2Only(params: {
	report: DiffReport
	sourceQuery: Core.Query<Config>
}): Promise<DecisionMap> {
	const { report, sourceQuery } = params
	const decisions: DecisionMap = new Map()
	for (const group of allGroups(report)) {
		const inst = await sourceQuery.any.getAttribute(group.primary.sourceRef, {
			name: 'inst',
			defaults: 'none',
		})
		decisions.set(group.id, inst === '2' ? 'accept' : 'skip')
	}
	return decisions
}
