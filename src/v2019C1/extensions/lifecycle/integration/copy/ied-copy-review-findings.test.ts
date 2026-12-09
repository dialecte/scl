import { applyCopy, applyCopyFrom, reportCopyFrom } from './copy-helpers'
import fallbackXml from './fixtures/review-fallback-supervision.scd.xml?raw'
import lettersXml from './fixtures/review-letters-in-device-names.scd.xml?raw'
import collisionTargetXml from './fixtures/review-publisher-name-collision-target.scd.xml?raw'
import renamedTargetXml from './fixtures/review-renamed-publisher-target.scd.xml?raw'
import lineageTargetXml from './fixtures/review-subnetwork-by-lineage-target.scd.xml?raw'
import ownP2TargetXml from './fixtures/review-target-holding-its-own-p2.scd.xml?raw'
import ownP2AndCopyTargetXml from './fixtures/review-target-holding-p2-and-p2-1.scd.xml?raw'
import sameP2TargetXml from './fixtures/review-target-holding-the-same-p2.scd.xml?raw'
import cbUuidSourceXml from './fixtures/review-two-access-points-cbuuid-source.scd.xml?raw'
import sourceXml from './fixtures/review-two-access-points-source.scd.xml?raw'
import withoutCommunicationXml from './fixtures/scd-without-communication.xml?raw'

import { describe, expect } from 'vitest'

import { runSclTestCases } from '@/v2019C1/test'

import type { IedCopyCase } from './copy-helpers.types'
import type {
	DecisionMap,
	DiffNode,
	DiffReport,
} from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'

// review-two-access-points-source.scd.xml (the source): P2 holds two access points (AP1 on N1, AP2 on N2) and an input from
// the GOOSE block gcb9 of P9, which is on N1. The target documents hold P9 (or a renamed P9) in other arrangements.

const P2_FROM_SOURCE: IedCopyCase = {
	verb: 'ied',
	ref: { tagName: 'IED', id: 'p2' },
	anchor: { tagName: 'SCL', id: 'target' },
}
const P2_IN_PROJECT: IedCopyCase = { ...P2_FROM_SOURCE, anchor: { tagName: 'SCL', id: 'project' } }
const P2_IN_SOURCE: IedCopyCase = { ...P2_FROM_SOURCE, anchor: { tagName: 'SCL', id: 'source' } }

function iedNamed(name: string): string {
	return `//default:IED[@name="${name}"]`
}

/** The consumer keeps the inputs of the copy: the registrations they imply are written on the publishers. */
function keepInputs(): DecisionMap {
	return new Map([['outside-references:input', 'accept']])
}

function inputRows(report: DiffReport): number {
	return report.instances
		.flatMap((instance) => instance.groups)
		.filter((group) => group.id === 'outside-references:input')
		.flatMap((group) => group.references ?? []).length
}

type AnotherCase = SclTest.BaseXmlTestCase & { targetXml: string }

async function copyP2ToTarget(params: {
	source: SclTest.ActParams<AnotherCase>['source']
	target: SclTest.ActParams<AnotherCase>['target']
	/** Whether the consumer keeps the inputs. Default: nothing decided. */
	keep?: boolean
}): Promise<void> {
	const { source, target, keep } = params
	if (!target) throw new Error('target required')
	await expect(
		applyCopyFrom({
			target,
			sourceQuery: source.query,
			copy: P2_FROM_SOURCE,
			...(keep ? { decide: keepInputs } : {}),
		}),
	).resolves.toBe('committed')
}

// The subnetwork a connection of the copy lands on follows the placement's order: the lineage (uuid) first, then the name.
// The target holds W1 with the lineage of N1 (where P9 is), and a twin named N1 of another lineage.
describe('ied copy from another document - the subnetwork by lineage before name', () => {
	const testCases: SclTest.TestCases<AnotherCase> = {
		// W1 carries the lineage of the source's N1 and P9; the twin N1 carries P3 only
		'P2 into a target holding W1 by lineage and a twin N1 → AP1 on W1, the access point P9 lists P2 with is AP1':
			{
				sourceXml,
				targetXml: lineageTargetXml,
				expectedQueries: [
					'//default:SubNetwork[@name="W1"]/default:ConnectedAP[@iedName="P2"][@apName="AP1"]',
					`${iedNamed('P9')}//default:GSEControl[@name="gcb9"]/default:IEDName[.="P2"][@apRef="AP1"]`,
				],
				unexpectedQueries: ['//default:SubNetwork[@name="N1"]/default:ConnectedAP[@iedName="P2"]'],
			},
	}

	async function act({
		source,
		target,
	}: SclTest.ActParams<AnotherCase>): Promise<SclTest.ActResult> {
		await copyP2ToTarget({ source, target, keep: true })
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// An input naming its control block by uuid is resolved by that uuid, across documents too: the publisher renamed in the
// target (its block named otherwise, or a block of the old name beside it) still gets its row and its registration.
describe('ied copy from another document - an input naming its block by uuid', () => {
	type UuidCase = AnotherCase & { expectedRows: number }

	const testCases: SclTest.TestCases<UuidCase> = {
		// the target holds P9A, its block gcbA carrying the uuid the input names; no P9
		'P2 into a target holding the block by uuid under another publisher and block name → the input listed, gcbA lists P2':
			{
				sourceXml: cbUuidSourceXml,
				targetXml: renamedTargetXml,
				expectedRows: 1,
				expectedQueries: [
					`${iedNamed('P9A')}//default:GSEControl[@name="gcbA"]/default:IEDName[.="P2"]`,
				],
			},
		// the target holds P9 with a gcb9 of another uuid, and P9A with the block by uuid
		'P2 into a target holding a P9 with a gcb9 of another uuid beside the block by uuid → the input listed, gcbA lists P2, gcb9 lists nobody':
			{
				sourceXml: cbUuidSourceXml,
				targetXml: collisionTargetXml,
				expectedRows: 1,
				expectedQueries: [
					`${iedNamed('P9A')}//default:GSEControl[@name="gcbA"]/default:IEDName[.="P2"]`,
				],
				unexpectedQueries: [`${iedNamed('P9')}//default:GSEControl[@name="gcb9"]/default:IEDName`],
			},
	}

	async function act({
		testCase,
		source,
		target,
	}: SclTest.ActParams<UuidCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		const reported = reportCopyFrom({
			target,
			sourceQuery: source.query,
			copy: P2_FROM_SOURCE,
		}).then(inputRows)
		await expect(reported).resolves.toBe(testCase.expectedRows)
		await copyP2ToTarget({ source, target, keep: true })
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// The supervision of an input the copy drops (the block of a publisher with the fixed right takes no registration) goes
// with it: the copy keeps no supervision of a block it no longer subscribes to.
describe('ied copy - the supervision of a dropped input', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		// P2 supervises gcb8 of P8 (fixed right) and subscribes it; the inputs are kept
		'P2 beside itself, inputs kept, the block of P8 takes no registration → the input dropped to its address, the supervision of gcb8 cleared':
			{
				sourceXml: fallbackXml,
				expectedQueries: [
					`${iedNamed('P2_1')}//default:ExtRef[@intAddr="in8"][not(@iedName)]`,
					`${iedNamed('P2_1')}//default:LN[@lnClass="LGOS"]`,
					`${iedNamed('P2')}//default:Val[.="P8LD0/LLN0.gcb8"]`,
				],
				unexpectedQueries: [`${iedNamed('P2_1')}//default:Val[.="P8LD0/LLN0.gcb8"]`],
			},
	}

	async function act({
		source,
	}: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<SclTest.ActResult> {
		await expect(
			applyCopy({ document: source, copy: P2_IN_PROJECT, decide: keepInputs }),
		).resolves.toBe('committed')
		return { assertOn: 'source' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// An appID names the IED, a logical device instance and `/`: a copy follows the IED name whatever the instance holds,
// a letter, a digit or an underscore (an instance is a letter or digit followed by letters, digits and underscores).
describe('ied copy - an identifier continued by a device instance of any form', () => {
	const testCases: SclTest.TestCases<SclTest.BaseXmlTestCase> = {
		// P2's three devices: LD_1 (underscore), 1_a (digit first, underscore), 0LD (digit first)
		'P2 beside itself → appID P2LD_1/LLN0.gcb21 follows the IED name (IED name, instance with an underscore, "/")':
			{
				sourceXml: lettersXml,
				expectedQueries: [
					`${iedNamed('P2_1')}//default:GSEControl[@name="gcb21"][@appID="P2_1LD_1/LLN0.gcb21"]`,
				],
				unexpectedQueries: [
					`${iedNamed('P2_1')}//default:GSEControl[@appID="P2LD_1/LLN0.gcb21_1"]`,
				],
			},
		// the device 1_a: its instance starts with a digit and holds an underscore
		'P2 beside itself → appID P21_a/LLN0.gcb22 follows the IED name (IED name, instance starting with a digit, "/")':
			{
				sourceXml: lettersXml,
				expectedQueries: [
					`${iedNamed('P2_1')}//default:GSEControl[@name="gcb22"][@appID="P2_11_a/LLN0.gcb22"]`,
				],
				unexpectedQueries: [`${iedNamed('P2_1')}//default:GSEControl[@appID="P21_a/LLN0.gcb22_1"]`],
			},
		// the device 0LD: its instance starts with a digit
		'P2 beside itself → appID P20LD/LLN0.gcb23 follows the IED name (IED name, instance starting with a digit, "/")':
			{
				sourceXml: lettersXml,
				expectedQueries: [
					`${iedNamed('P2_1')}//default:GSEControl[@name="gcb23"][@appID="P2_10LD/LLN0.gcb23"]`,
				],
				unexpectedQueries: [`${iedNamed('P2_1')}//default:GSEControl[@appID="P20LD/LLN0.gcb23_1"]`],
			},
	}

	async function act({
		source,
	}: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<SclTest.ActResult> {
		await expect(applyCopy({ document: source, copy: P2_IN_PROJECT })).resolves.toBe('committed')
		return { assertOn: 'source' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// No connection of a copy keeps an empty access point uuid (an empty value is no uuid): each one names the access point of
// the copy it belongs to, or no uuid is written. P2's two access points are on two subnetworks.
describe('ied copy - no connection with an empty access point uuid', () => {
	const testCases: SclTest.TestCases<AnotherCase | SclTest.BaseXmlTestCase> = {
		// inside the document: P2 is on N1 (AP1) and N2 (AP2)
		'P2 beside itself → every connection of P2_1 names its own access point, none empty': {
			sourceXml,
			expectedQueries: [
				'//default:SubNetwork[@name="N1"]/default:ConnectedAP[@iedName="P2_1"][@apName="AP1"]',
				'//default:SubNetwork[@name="N2"]/default:ConnectedAP[@iedName="P2_1"][@apName="AP2"]',
			],
			unexpectedQueries: [
				'//default:ConnectedAP[@apUuid=""]',
				'//default:ConnectedAP[@iedName="P2_1"][not(@apUuid)]',
				`//default:ConnectedAP[@iedName="P2_1"][@apUuid = ${iedNamed('P2')}/default:AccessPoint/@uuid]`,
			],
		},
		// into a document without Communication: the whole Communication of P2 is added
		'P2 into a document without Communication → every connection added names its own access point, none empty':
			{
				sourceXml,
				targetXml: withoutCommunicationXml,
				expectedQueries: [
					'//default:SubNetwork[@name="N1"]/default:ConnectedAP[@iedName="P2"][@apName="AP1"]',
					'//default:SubNetwork[@name="N2"]/default:ConnectedAP[@iedName="P2"][@apName="AP2"]',
				],
				unexpectedQueries: [
					'//default:ConnectedAP[@apUuid=""]',
					'//default:ConnectedAP[not(@apUuid)]',
				],
			},
	}

	async function act({
		testCase,
		source,
		target,
	}: SclTest.ActParams<SclTest.BaseXmlTestCase>): Promise<SclTest.ActResult> {
		if ('targetXml' in testCase) {
			await copyP2ToTarget({ source, target })
			return { assertOn: 'target' }
		}
		await expect(applyCopy({ document: source, copy: P2_IN_SOURCE })).resolves.toBe('committed')
		return { assertOn: 'source' }
	}

	runSclTestCases.withExport({ testCases, act })
})

/** Every node a report lists: each instance's tree, each group's primary and companions, and what is below them. */
function reportedNodes(report: DiffReport): DiffNode[] {
	const seen = new Set<DiffNode>()
	const pending = report.instances.flatMap((instance) => [
		instance.tree,
		...instance.groups.flatMap((group) => [group.primary, ...group.companions]),
	])
	while (pending.length > 0) {
		const node = pending.pop() as DiffNode
		if (seen.has(node)) continue
		seen.add(node)
		pending.push(...node.children)
	}
	return [...seen]
}

// The copy is written under a name the project does not hold (P2_1, P2_2): the connections it adds name that name, so the
// project's own P2 and its connection on the same subnetwork are no collision. Nothing waits for a decision, the apply
// commits, the copy has its connection and the project's P2 is as it was.
describe('ied copy from another document - a project holding its own P2', () => {
	type OwnCase = AnotherCase & { copiedAs: string }

	const testCases: SclTest.TestCases<OwnCase> = {
		// the target holds its own P2, connected on N1 (matched by uuid): the copy is numbered P2_1
		'P2 into a project holding its own P2 on the matched N1 → no collision, no decision awaited, P2_1 connected on N1, P2 untouched':
			{
				sourceXml,
				targetXml: ownP2TargetXml,
				copiedAs: 'P2_1',
				expectedQueries: [
					'//default:SubNetwork[@name="N1"]/default:ConnectedAP[@iedName="P2_1"][@apName="AP1"]',
					'//default:SubNetwork[@name="N1"]/default:ConnectedAP[@iedName="P2"][@apName="AP1"]',
				],
				unexpectedQueries: [
					`//default:ConnectedAP[@iedName="P2"][@apUuid = ${iedNamed('P2_1')}/default:AccessPoint/@uuid]`,
				],
			},
		// the target holds P2 and P2_1, both connected on N1: the copy is numbered P2_2
		'P2 into a project holding P2 and P2_1 on the matched N1 → no collision, P2_2 connected on N1, both of the project untouched':
			{
				sourceXml,
				targetXml: ownP2AndCopyTargetXml,
				copiedAs: 'P2_2',
				expectedQueries: [
					'//default:SubNetwork[@name="N1"]/default:ConnectedAP[@iedName="P2_2"][@apName="AP1"]',
					'//default:SubNetwork[@name="N1"]/default:ConnectedAP[@iedName="P2_1"][@apName="AP1"]',
					'//default:SubNetwork[@name="N1"]/default:ConnectedAP[@iedName="P2"][@apName="AP1"]',
				],
			},
		// the target holds the same P2: the same access point uuids, connected on N1 and N2
		'P2 into a document holding the same P2 → no collision, no decision awaited, P2_1 connected on N1 and N2, P2 unchanged':
			{
				sourceXml,
				targetXml: sameP2TargetXml,
				copiedAs: 'P2_1',
				expectedQueries: [
					'//default:SubNetwork[@name="N1"]/default:ConnectedAP[@iedName="P2_1"][@apName="AP1"]',
					'//default:SubNetwork[@name="N2"]/default:ConnectedAP[@iedName="P2_1"][@apName="AP2"]',
					`//default:SubNetwork[@name="N1"]/default:ConnectedAP[@iedName="P2"][@apUuid = ${iedNamed('P2')}/default:AccessPoint[@name="AP1"]/@uuid]`,
					`//default:SubNetwork[@name="N2"]/default:ConnectedAP[@iedName="P2"][@apUuid = ${iedNamed('P2')}/default:AccessPoint[@name="AP2"]/@uuid]`,
					iedNamed('P2_1'),
				],
				unexpectedQueries: [
					`//default:ConnectedAP[@iedName="P2_1"][@apUuid = ${iedNamed('P2')}/default:AccessPoint/@uuid]`,
				],
			},
	}

	async function act({
		testCase,
		source,
		target,
	}: SclTest.ActParams<OwnCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		const reported = reportCopyFrom({
			target,
			sourceQuery: source.query,
			copy: P2_FROM_SOURCE,
		}).then(function summarize(report) {
			return {
				collisions: reportedNodes(report).filter((node) => node.identityCollision).length,
				waiting: report.instances
					.flatMap((instance) => instance.groups)
					.filter((group) => group.requiresDecision).length,
				copiedAs: report.instances.length > 0 ? testCase.copiedAs : '',
			}
		})
		await expect(reported).resolves.toEqual({
			collisions: 0,
			waiting: 0,
			copiedAs: testCase.copiedAs,
		})
		await copyP2ToTarget({ source, target })
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})
