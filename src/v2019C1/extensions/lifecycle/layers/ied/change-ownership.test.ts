import fork1Xml from '../../integration/ied/fixtures/isd-bcu1-version-1.xml?raw'
import forkBusXml from '../../integration/ied/fixtures/isd-bcu1-version-2-connection-on-bus-b.xml?raw'
import describingInput from '../../integration/ied/fixtures/isd-template-of-a-bay-controller-describing-the-disconnector-input.xml?raw'
import describingInputOnRevision from '../../integration/ied/fixtures/isd-template-of-a-bay-controller-revised-describing-the-disconnector-input.xml?raw'
import renamingCtrl from '../../integration/ied/fixtures/isd-template-of-a-bay-controller-revised-renaming-ctrl-to-ctl.xml?raw'
import renumberingGoose from '../../integration/ied/fixtures/isd-template-of-a-bay-controller-revised-renumbering-the-goose-application.xml?raw'
import revised from '../../integration/ied/fixtures/isd-template-of-a-bay-controller-revised.xml?raw'
import thirdRevision from '../../integration/ied/fixtures/isd-template-of-a-bay-controller-third-revision-sending-lphd.xml?raw'
import projectNorthWithSub1 from '../../integration/ied/fixtures/project-north-with-bcu1-and-sub1-subscribing-to-it.xml?raw'
import projectNorth from '../../integration/ied/fixtures/project-north-with-bcu1-placed-from-the-template-first-revision.xml?raw'
import projectNorthSub1OnGoose from '../../integration/ied/fixtures/project-north-with-sub1-subscribed-to-ptrc-through-position-goose.xml?raw'
import projectNorthRegisteringSub1 from '../../integration/ied/fixtures/project-north-with-the-goose-control-registering-sub1.xml?raw'
import projectSouth from '../../integration/ied/fixtures/project-south-with-relay-r1-and-bay-q01-to-place-into.xml?raw'
import icdVersion2 from '../../update/transaction/fixtures/icd-p1-version-2-gaining-ptoc-ggio-and-lgos-2-dropping-ptrc.xml?raw'
import projectWestReadingOwnLgos from '../../update/transaction/fixtures/project-west-with-bay1-p1-reading-its-own-lgos2.xml?raw'

import { describe, expect } from 'vitest'

import {
	importSource,
	onlyIed,
	projectRoot,
} from '@/v2019C1/extensions/lifecycle/apply/ied-placement-test-steps'
import { runSclTestCases } from '@/v2019C1/test'

import type { Config, Scl } from '@/v2019C1/config'
import type { ChangeOwnership } from '@/v2019C1/extensions/lifecycle/engine/change-ownership.types'
import type { DiffNode, DiffReport } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'
import type * as Core from '@dialecte/core'

type OwnershipCase = SclTest.BaseXmlTestCase & {
	/** The name the source file is imported under: its extension is the type of file the source is. */
	sourceFileName: string
	/** The IED of the source, by name; the only IED of the file when absent. */
	sourceIed?: string
	/** The IED of the project the update starts from, by name or record id. */
	updates: string
	/** The groups listed, `<change> <tag>`, each with `<owners> [! <flags>]` or `none`. */
	expected: string[]
}

type ForkCase = SclTest.BaseXmlTestCase & {
	/** The name of the IED the other version holds. */
	sourceIed: string
	expected: string[]
}

// Each changed node of an IED update report, and each group, says which tool owns it and what of the IED tool's limits
// it touches; the flags are told only when the source is a file of an IED tool.
describe('query.lifecycle.report - who owns the changes of an IED update', () => {
	const testCases: SclTest.TestCases<OwnershipCase> = {
		'a value changed and a logical node dropped that only its own IED reads, an ICD → the value and the logical node ied-tool, no flag':
			{
				// BAY1_P1's version 2 drops PTRC1, which only its own LGOS2 reads, and changes a value
				sourceXml: icdVersion2,
				targetXml: projectWestReadingOwnLgos,
				sourceFileName: 'P1.icd',
				updates: 'bay1-p1',
				expected: ['modified Val: ied-tool', 'removed LN: ied-tool', 'target-only LN: ied-tool'],
			},
		'an input rebound and an input dropped that holds no internal address, an ICD → each system-tool, data-flow; the logical node it sits in ied-tool':
			{
				// the revision rebinds an input by its service and drops PTRC, which an input of SUB1 names
				sourceXml: revised,
				targetXml: projectNorthWithSub1,
				sourceFileName: 'BCU_Template.icd',
				sourceIed: 'SPECIFICATION',
				updates: 'BCU1',
				expected: [
					'added LN: ied-tool',
					'modified ExtRef: system-tool ! data-flow',
					'removed ExtRef: system-tool ! data-flow',
					'removed LN: ied-tool ! referenced-data',
				],
			},
		'a logical node dropped that another IED subscribes to, the file an ISD → ied-tool, no flag, the removed input system-tool':
			{
				// the same revision and project, the file an ISD: the owners are told, the limits are not
				sourceXml: revised,
				targetXml: projectNorthWithSub1,
				sourceFileName: 'BCU_Template.isd',
				sourceIed: 'SPECIFICATION',
				updates: 'BCU1',
				expected: ['removed ExtRef: system-tool', 'removed LN: ied-tool'],
			},
		'a logical node dropped that an LNode of the substation section is bound to, an ICD → ied-tool, referenced-data':
			{
				// PTRC is dropped, an LNode of LineProtection is bound to it, no other IED reads it
				sourceXml: revised,
				targetXml: projectNorth,
				sourceFileName: 'BCU_Template.icd',
				sourceIed: 'SPECIFICATION',
				updates: 'BCU1',
				expected: ['removed LN: ied-tool ! referenced-data'],
			},
		'a logical device renamed, an ICD → ied-tool, name': {
			// the revision renames the device CTRL to CTL
			sourceXml: renamingCtrl,
			targetXml: projectNorthWithSub1,
			sourceFileName: 'BCU_Template.icd',
			sourceIed: 'SPECIFICATION',
			updates: 'BCU1',
			expected: ['modified LDevice: ied-tool ! name'],
		},
		'a logical device renamed, an ISD → ied-tool, no flag': {
			// the same revision and project, the file an ISD
			sourceXml: renamingCtrl,
			targetXml: projectNorthWithSub1,
			sourceFileName: 'BCU_Template.isd',
			sourceIed: 'SPECIFICATION',
			updates: 'BCU1',
			expected: ['modified LDevice: ied-tool'],
		},
		'an entry added to a data set another IED subscribes to, an ICD → system-tool, used-by-another-ied':
			{
				// SUB1 subscribes to PTRC1 through the position GOOSE; the revision adds an entry to its data set
				sourceXml: thirdRevision,
				targetXml: projectNorthSub1OnGoose,
				sourceFileName: 'BCU_Template.icd',
				sourceIed: 'SPECIFICATION',
				updates: 'BCU1',
				expected: ['added FCDA: system-tool ! used-by-another-ied'],
			},
		'an input holding an internal address whose description alone changes, an ICD → ied-tool, no flag':
			{
				// the first revision describes the busbar disconnector input otherwise, and names no service as the project's input
				sourceXml: describingInput,
				targetXml: projectNorth,
				sourceFileName: 'BCU_Template.icd',
				sourceIed: 'SPECIFICATION',
				updates: 'BCU1',
				expected: ['modified ExtRef: ied-tool'],
			},
		'an input holding an internal address whose description and service change, an ICD → both owners, data-flow':
			{
				// the revision gives the input another service; its description changes with it
				sourceXml: describingInputOnRevision,
				targetXml: projectNorth,
				sourceFileName: 'BCU_Template.icd',
				sourceIed: 'SPECIFICATION',
				updates: 'BCU1',
				expected: ['modified ExtRef: ied-tool+system-tool ! data-flow'],
			},
		'a control block changed whose data set another IED subscribes to, an ICD → system-tool, used-by-another-ied':
			{
				// the revision renumbers the application of PositionGoose, whose data set SUB1 subscribes to
				sourceXml: renumberingGoose,
				targetXml: projectNorthSub1OnGoose,
				sourceFileName: 'BCU_Template.icd',
				sourceIed: 'SPECIFICATION',
				updates: 'BCU1',
				expected: ['modified GSEControl: system-tool ! used-by-another-ied'],
			},
		'a control block changed that registers another IED as its client, an ICD → system-tool, used-by-another-ied':
			{
				// SUB1 subscribes to nothing; PositionGoose names it in an IEDName
				sourceXml: renumberingGoose,
				targetXml: projectNorthRegisteringSub1,
				sourceFileName: 'BCU_Template.icd',
				sourceIed: 'SPECIFICATION',
				updates: 'BCU1',
				expected: ['modified GSEControl: system-tool ! used-by-another-ied'],
			},
		'a control block changed that no other IED uses, an ICD → ied-tool, no flag': {
			// the same revision, the project without SUB1
			sourceXml: renumberingGoose,
			targetXml: projectNorth,
			sourceFileName: 'BCU_Template.icd',
			sourceIed: 'SPECIFICATION',
			updates: 'BCU1',
			expected: ['modified GSEControl: ied-tool'],
		},
		'the same entry added where no other IED subscribes, an ICD → ied-tool, no flag': {
			// the same revision, the project without a subscriber
			sourceXml: thirdRevision,
			targetXml: projectNorth,
			sourceFileName: 'BCU_Template.icd',
			sourceIed: 'SPECIFICATION',
			updates: 'BCU1',
			expected: ['added FCDA: ied-tool'],
		},
	}

	async function act({
		project,
		target,
		testCase,
	}: SclTest.ActParams<OwnershipCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const report = await updateReport({ project, target, testCase })
		expect(listGroups({ report, expected: testCase.expected })).toEqual(sorted(testCase.expected))
	}

	runSclTestCases.withoutExport({ testCases, act })
})

// A fork of another version of an open IED file: its Communication is the file's own, the system tool's.
describe('query.lifecycle.report - who owns the changes of a fork of an open IED file', () => {
	const testCases: SclTest.TestCases<ForkCase> = {
		'the connection moved to another subnetwork, an ICD → the subnetwork and the connection dropped system-tool, communication':
			{
				// version 2 moves the only connection of BCU1 from StationBus to Bus_B
				sourceXml: forkBusXml,
				targetXml: fork1Xml,
				sourceIed: 'BCU1',
				expected: [
					'added SubNetwork: system-tool ! communication',
					'target-only ConnectedAP: system-tool ! communication',
				],
			},
	}

	async function act({ project, testCase }: SclTest.ActParams<ForkCase>): Promise<void> {
		const report = await forkReport({ project, testCase })
		expect(listGroups({ report, expected: testCase.expected })).toEqual(sorted(testCase.expected))
	}

	runSclTestCases.withoutExport({ testCases, act })
})

type FirstPlacementCase = SclTest.BaseXmlTestCase

// Nothing is configured yet in a first placement: no group and no node carries an ownership.
describe('query.lifecycle.report - the first placement of an IED', () => {
	const testCases: SclTest.TestCases<FirstPlacementCase> = {
		'an IED placed for the first time → no group and no node carries an ownership': {
			// the revision's IED is placed into a project holding none of its template
			sourceXml: revised,
			targetXml: projectSouth,
		},
	}

	async function act({ project, target }: SclTest.ActParams<FirstPlacementCase>): Promise<void> {
		if (!target) throw new Error('target required')
		const sourceQuery = await importSource({
			project,
			xml: revised,
			fileName: 'BCU_Template.isd',
		})
		const ref = await iedNamed({ query: sourceQuery, name: 'SPECIFICATION' })
		const anchor = await projectRoot(target.query)
		const report = await target.query.lifecycle.report({ verb: 'ied', sourceQuery, ref, anchor })
		const groups = report.instances.flatMap((instance) => instance.groups)
		expect(groups.length).toBeGreaterThan(0)
		const owned = [
			...groups.filter((group) => group.ownership),
			...report.instances
				.flatMap((instance) => changedNodes({ node: instance.tree }))
				.filter((node) => node.ownership),
		]
		expect(owned).toEqual([])
	}

	runSclTestCases.withoutExport({ testCases, act })
})

/** The groups of the report the lines name (`<change> <tag>`), each with its ownership, once, sorted. */
function listGroups(params: { report: DiffReport; expected: readonly string[] }): string[] {
	const watched = watchedOf({ lines: params.expected })
	const listed = params.report.instances
		.flatMap((instance) => instance.groups)
		.filter((group) => watched.has(`${group.change} ${group.primary.tagName}`))
		.map(
			(group) => `${group.change} ${group.primary.tagName}: ${describeOwnership(group.ownership)}`,
		)
	return sorted([...new Set(listed)])
}

/** The `<change> <tag>` each line starts with. */
function watchedOf(params: { lines: readonly string[] }): Set<string> {
	return new Set(params.lines.map((line) => line.slice(0, line.indexOf(':'))))
}

/** The lines in order. */
function sorted(lines: readonly string[]): string[] {
	return [...lines].sort()
}

/** The report of the update of the project's IED the case names, from the case's source file. */
async function updateReport(params: {
	project: SclTest.ActParams<OwnershipCase>['project']
	target: NonNullable<SclTest.ActParams<OwnershipCase>['target']>
	testCase: OwnershipCase
}): Promise<DiffReport> {
	const { project, target, testCase } = params
	const sourceQuery = await importSource({
		project,
		xml: testCase.sourceXml,
		fileName: testCase.sourceFileName,
	})
	const ref = testCase.sourceIed
		? await iedNamed({ query: sourceQuery, name: testCase.sourceIed })
		: await onlyIed({ sourceQuery })
	const targetInstance = await iedOf({ query: target.query, updates: testCase.updates })
	const anchor = await projectRoot(target.query)
	return target.query.lifecycle.report({ verb: 'ied', sourceQuery, ref, anchor, targetInstance })
}

/** The report of a fork of another version of an open file, both imported into the project. */
async function forkReport(params: {
	project: SclTest.ActParams<ForkCase>['project']
	testCase: ForkCase
}): Promise<DiffReport> {
	const { project, testCase } = params
	const opened = await project.importFile(
		new File([testCase.targetXml ?? ''], 'BCU1.isd', { type: 'text/xml' }),
	)
	const open = project.openDocument(opened.documentId)
	const sourceQuery = await importSource({
		project,
		xml: testCase.sourceXml,
		fileName: 'BCU1.icd',
	})
	const ref = await iedNamed({ query: sourceQuery, name: testCase.sourceIed })
	const anchor = await projectRoot(open.query)
	return open.query.lifecycle.report({ verb: 'ied', scenario: 'fork', sourceQuery, ref, anchor })
}

/** The nodes of a tree that changed. */
function changedNodes(params: { node: DiffNode }): DiffNode[] {
	const { node } = params
	return [
		...(node.change === 'unchanged' ? [] : [node]),
		...node.children.flatMap((child) => changedNodes({ node: child })),
	]
}

/** `<owners joined by +>` and, when flagged, `! <flags joined by comma>`; `none` for a change that carries none. */
function describeOwnership(ownership: ChangeOwnership | undefined): string {
	if (!ownership) return 'none'
	const flags = ownership.iedToolMayNot?.length ? ` ! ${ownership.iedToolMayNot.join(',')}` : ''
	return `${ownership.owners.join('+')}${flags}`
}

/** The IED of a document named so. */
async function iedNamed(params: {
	query: Core.Query<Config>
	name: string
}): Promise<Scl.Ref<'IED'>> {
	const [ied] = await params.query.findByAttributes({
		tagName: 'IED',
		attributes: { name: params.name },
	})
	if (!ied) throw new Error(`no IED ${params.name}`)
	return { tagName: 'IED', id: ied.id }
}

/** The project's IED the update starts from: by name, else the record id. */
async function iedOf(params: {
	query: Core.Query<Config>
	updates: string
}): Promise<Scl.Ref<'IED'>> {
	const [ied] = await params.query.findByAttributes({
		tagName: 'IED',
		attributes: { name: params.updates },
	})
	return { tagName: 'IED', id: ied?.id ?? params.updates }
}
