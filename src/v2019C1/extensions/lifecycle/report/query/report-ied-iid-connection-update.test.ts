import icdGainingAGseForGcb1 from '../../update/transaction/fixtures/icd-p1-version-2-keeping-the-uuids-configversion-1-ap1-gaining-a-gse-for-gcb1.xml?raw'
import iidAddressed10009 from '../../update/transaction/fixtures/iid-connection-update/iid-p1-addressed-10-0-0-9.xml?raw'
import iidAp2Addressed10008 from '../../update/transaction/fixtures/iid-connection-update/iid-p1-ap2-addressed-10-0-0-8.xml?raw'
import iidGcb1GainingAVlanPriority from '../../update/transaction/fixtures/iid-connection-update/iid-p1-gcb1-gaining-a-vlan-priority.xml?raw'
import iidGcb1OnAnotherMac from '../../update/transaction/fixtures/iid-connection-update/iid-p1-gcb1-on-another-mac.xml?raw'
import iidMsvcb1OnAnotherAppid from '../../update/transaction/fixtures/iid-connection-update/iid-p1-msvcb1-on-another-appid.xml?raw'
import projectNorth from '../../update/transaction/fixtures/iid-connection-update/project-north-with-p1-addressed-on-w1.xml?raw'
import projectWestGcb1WithoutAppid from '../../update/transaction/fixtures/iid-connection-update/project-west-with-bay1-p1-gse-of-gcb1-without-appid.xml?raw'

import { describe, expect } from 'vitest'

import {
	importSource,
	onlyIed,
	projectRoot,
} from '@/v2019C1/extensions/lifecycle/apply/ied-placement-test-steps'
import { allGroups } from '@/v2019C1/extensions/lifecycle/engine/diff'
import {
	appidOfMsvcb1,
	groupSummaries,
	iidUpdateOfP1,
	ipOfAp1,
	ipOfAp2,
	macOfGcb1,
	subscribersOf,
} from '@/v2019C1/extensions/lifecycle/update/transaction/__tests__/iid-connection-update-test-steps'
import { reportOrFail } from '@/v2019C1/extensions/lifecycle/update/transaction/ied-template-base-test-steps'
import { runSclTestCases } from '@/v2019C1/test'

import type { Scl } from '@/v2019C1/config'
import type { SclTest } from '@/v2019C1/test'

type ReportCase = SclTest.BaseXmlTestCase & { expected: unknown }

// what the system tool owns in a connection, the IED tool may not change
const SYSTEM_TOOL = { owners: ['system-tool'], flags: ['communication'] }
const SUB1 = {
	ied: { tagName: 'IED', id: 'sub1' },
	inputs: [{ tagName: 'ExtRef', id: 'sub1-in1' }],
	registrations: [{ tagName: 'IEDName', id: 'p1-gcb1-registers-sub1' }],
}
const SUB2_OF_GCB1 = {
	ied: { tagName: 'IED', id: 'sub2' },
	inputs: [{ tagName: 'ExtRef', id: 'sub2-in1' }],
	registrations: [],
}

// An address value the IID gives otherwise on a connection the project holds is a change of its own, the system tool's,
// suggested skip: the project's value stays unless the consumer accepts the IID's.
describe('query.lifecycle.report - an address value P1 s IID changes on a connection the project holds', () => {
	const testCases: SclTest.TestCases<ReportCase> = {
		'P1 s IID addressing P1 10.0.0.9 on W1 → one group modifying P1 s IP on its W1 connection from 10.0.0.1 to 10.0.0.9, suggested skip, owned by the system tool, flagged communication, and no other group':
			{
				sourceXml: iidAddressed10009,
				targetXml: projectNorth,
				expected: [ipOfAp1()],
			},
		'P1 s IID addressing its second access point 10.0.0.8 → one group modifying the IP of that access point s connection only, suggested skip':
			{
				sourceXml: iidAp2Addressed10008,
				targetXml: projectNorth,
				expected: [ipOfAp2()],
			},
	}

	async function act({ project, target, testCase }: SclTest.ActParams<ReportCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const update = await iidUpdateOfP1({ project, target, sourceXml: testCase.sourceXml })
		const report = await reportOrFail(target.query.lifecycle.report(update))
		const groups = await groupSummaries({
			report,
			sourceQuery: update.sourceQuery,
			targetQuery: target.query,
		})
		expect(groups).toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// A change of a GSE's or an SMV's address lists the IEDs subscribing that control block: their inputs naming it and
// their registration in it, beside the decision.
describe('query.lifecycle.report - the IEDs subscribing a control block whose address P1 s IID changes', () => {
	const testCases: SclTest.TestCases<ReportCase> = {
		'P1 s IID giving the GSE of GCB1 another MAC address and minimum time → one group modifying that MAC address, suggested skip, listing SUB1 with its input and its registration and SUB2 with its input, and no group for the minimum time':
			{
				sourceXml: iidGcb1OnAnotherMac,
				targetXml: projectNorth,
				expected: {
					groups: [macOfGcb1()],
					subscribers: [[SUB1, SUB2_OF_GCB1]],
				},
			},
		'P1 s IID giving the SMV of MSVCB1 another APPID → one group modifying it, suggested skip, listing SUB2 with its input':
			{
				sourceXml: iidMsvcb1OnAnotherAppid,
				targetXml: projectNorth,
				expected: {
					groups: [appidOfMsvcb1()],
					subscribers: [
						[
							{
								ied: { tagName: 'IED', id: 'sub2' },
								inputs: [{ tagName: 'ExtRef', id: 'sub2-in2' }],
								registrations: [],
							},
						],
					],
				},
			},
		'P1 s IID giving the GSE of GCB1 a VLAN priority the project lacks → one group adding it, suggested accept, listing SUB1 and SUB2':
			{
				sourceXml: iidGcb1GainingAVlanPriority,
				targetXml: projectNorth,
				expected: {
					groups: [
						{
							line: 'added P',
							type: 'VLAN-PRIORITY',
							on: 'GSE GCB1',
							suggested: 'accept',
							...SYSTEM_TOOL,
						},
					],
					subscribers: [[SUB1, SUB2_OF_GCB1]],
				},
			},
	}

	async function act({ project, target, testCase }: SclTest.ActParams<ReportCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const update = await iidUpdateOfP1({ project, target, sourceXml: testCase.sourceXml })
		const report = await reportOrFail(target.query.lifecycle.report(update))
		const groups = await groupSummaries({
			report,
			sourceQuery: update.sourceQuery,
			targetQuery: target.query,
		})
		const subscribers = allGroups(report).map((group) => subscribersOf(group))
		expect({ groups, subscribers }).toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// One connection of an access point on its own subnetwork, readdressed, is compared, never told as moved.
describe('query.lifecycle.report - P1 s IID readdressing its one connection on its own subnetwork', () => {
	const testCases: SclTest.TestCases<ReportCase> = {
		'P1 s IID addressing P1 10.0.0.9 on W1, the one subnetwork of its one connection → no connection-subnetwork-kept warning':
			{
				sourceXml: iidAddressed10009,
				targetXml: projectNorth,
				expected: 'connection-subnetwork-kept',
			},
	}

	async function act({ project, target, testCase }: SclTest.ActParams<ReportCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const update = await iidUpdateOfP1({ project, target, sourceXml: testCase.sourceXml })
		const report = await reportOrFail(target.query.lifecycle.report(update))
		const codes = (report.warnings ?? []).map((warning) => String(warning.code))
		expect(codes).not.toContain(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// The IEDs subscribing a control block are listed beside an address value of an IED's own file only: the update of a
// template's instance lists none, whatever its connections gain.
describe('query.lifecycle.report - BAY1_P1 updated from its ICD, the GSE of gcb1 it holds gaining an APPID', () => {
	const testCases: SclTest.TestCases<ReportCase> = {
		'BAY1_P1 s ICD giving the GSE of gcb1 the project holds an APPID it lacks → one group adding that APPID, listing no subscribers':
			{
				sourceXml: icdGainingAGseForGcb1,
				targetXml: projectWestGcb1WithoutAppid,
				expected: [{ line: 'added P', subscribedBy: false }],
			},
	}

	async function act({ project, target, testCase }: SclTest.ActParams<ReportCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const sourceQuery = await importSource({ project, xml: testCase.sourceXml, fileName: 'P1.icd' })
		const ref = await onlyIed({ sourceQuery })
		const anchor = await projectRoot(target.query)
		const [bay1] = await target.query.findByAttributes({
			tagName: 'IED',
			attributes: { name: 'BAY1_P1' },
		})
		const targetInstance: Scl.Ref<'IED'> = { tagName: 'IED', id: bay1?.id ?? 'BAY1_P1' }
		const report = await reportOrFail(
			target.query.lifecycle.report({ verb: 'ied', sourceQuery, ref, anchor, targetInstance }),
		)
		const addressValues = allGroups(report)
			.filter((group) => group.primary.tagName === 'P')
			.map((group) => ({
				line: `${group.change} ${group.primary.tagName}`,
				subscribedBy: 'subscribedBy' in group,
			}))
		expect(addressValues).toEqual(testCase.expected)
	}

	runSclTestCases.withoutExport({ testCases, act })
})
