import iidBound from './fixtures/iid-p1-bound-to-q-of-the-project-and-to-x-of-another.xml?raw'
import iidFixedOwnedElsewhere from './fixtures/iid-p1-fixed-and-owned-by-another-project.xml?raw'
import iidWhoseOutputHoldsNothingElse from './fixtures/iid-p1-whose-output-to-x-holds-nothing-else.xml?raw'
import iidWithSubstation from './fixtures/iid-p1-with-a-substation-of-one-lnode.xml?raw'
import iidDataflowNoOwner from './fixtures/iid-p1-with-the-dataflow-right-and-no-owner.xml?raw'
import iidFullOwnedByP from './fixtures/iid-p1-with-the-full-right-owned-by-the-project-p.xml?raw'
import projectEmpty from './fixtures/project-p-empty.xml?raw'
import projectWithAnotherP1 from './fixtures/project-p-holding-another-p1.xml?raw'
import projectWithIidUuidAsP1 from './fixtures/project-p-holding-the-iid-ied-uuid-as-another-p1.xml?raw'
import projectWithIidUuidAsP9 from './fixtures/project-p-holding-the-iid-ied-uuid-as-p9.xml?raw'
import projectWithIidSubstation from './fixtures/project-p-holding-the-substation-of-the-iid.xml?raw'
import projectOnW1WithQ from './fixtures/project-p-on-w1-holding-q.xml?raw'
import projectWithIidLnUuid from './fixtures/project-p-whose-z-holds-a-logical-node-uuid-of-the-iid.xml?raw'
import { importSource, onlyIed, projectRoot } from './ied-placement-test-steps'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import { readAttribute } from '@/v2019C1/helpers'
import { runSclTestCases } from '@/v2019C1/test'

import type {
	DecisionGroup,
	DiffNode,
	DiffReport,
	GroupDecision,
} from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'

const IID_FILE_NAME = 'P1.iid'

type PlacementCase = SclTest.BaseXmlTestCase & {
	/** The consumer's decision on the IED group. Default: accept. */
	decision?: GroupDecision
	expectedGroup?: Pick<DecisionGroup, 'requiresDecision' | 'needsName'>
	/** What the report lists, one line per warning: its code, then what it names (see `describeWarning`). */
	expectedWarnings: string[]
	/** The `desc` of IID inputs the report holds no node for (left out by the placement). */
	expectedNotReported?: string[]
	expectedRefusal?: { key: string; meta: Record<string, unknown> }
}

// The IED of an IID joins the project as the file describes it, as a fork: its uuids kept (one the file lacks minted),
// its connections with their addresses on the project's subnetwork of the same name, the IID recorded in its source
// files; its references to an IED the project does not hold cut (an input left out or written without its source, a
// receiver left out, the rest kept and listed), those to an IED the project holds kept and listed; a binding carrying a
// uuid judged by it; the project takes it as its own (no fix or dataflow right, no other project's owner). The report
// lists what the apply writes.
describe('tx.lifecycle.apply - the IED of an IID placed in a project', () => {
	const testCases: SclTest.TestCases<PlacementCase> = {
		// iidBound: P1 on W1 (address, GOOSE), inputs / outputs / receivers / clients / KDC / LGOS naming Q (held by P), X (held by none), a Q of another project, itself; a GGIO without uuid
		// projectOnW1WithQ: P on W1 (its own uuid, no bit rate) holding Q publishing QGoose
		'the IID of P1 into P holding Q → P1 with its uuids, on the project W1 with its address and GOOSE, the IID recorded, references to X cut, to Q kept':
			{
				sourceXml: iidBound,
				targetXml: projectOnW1WithQ,
				expectedWarnings: [
					'ied-reference-dangling X',
					'ied-reference-left-out X',
					'ied-reference-left-out X',
					'input-bound-outside Q',
					'input-incomplete desc',
					'input-removed X',
					'input-unbound Q',
					'input-unbound X',
					'input-unbound X',
					'input-unbound X',
					'supervision-source-absent',
				],
				expectedNotReported: ['system input from x'],
				expectedQueries: [
					// identity: the IID's uuids, no lineage stamped; a uuid minted where the IID gives none
					'/default:SCL[count(default:IED)=2]/default:IED[@name="P1"][@uuid="a0000000-0000-4000-8000-000000000010"][not(@templateUuid)]',
					'//default:IED[@name="P1"]//default:LN[@lnClass="PTOC"][@uuid="a0000000-0000-4000-8000-000000000022"][not(@templateUuid)]',
					'//default:IED[@name="P1"]//default:LN[@lnClass="GGIO"][@inst="2"][string-length(@uuid)=36]',
					// communication: on the project's W1, its settings the project's, with the IID's address and GOOSE
					'/default:SCL/default:Communication[count(default:SubNetwork)=1]/default:SubNetwork[@name="W1"][@uuid="b0000000-0000-4000-8000-000000000002"][not(default:BitRate)]/default:ConnectedAP[@iedName="P1"][@apUuid="a0000000-0000-4000-8000-000000000011"]/default:Address/default:P[@type="IP"][.="10.0.0.5"]',
					'//default:ConnectedAP[@iedName="P1"]/default:GSE[@cbName="GooseOut"]/default:Address/default:P[@type="APPID"][.="0005"]',
					// provenance: the IID last in its source files
					'//default:IED[@name="P1"]/default:IEDSourceFiles/default:SclFileReference[last()][@fileType="IID"][@fileUuid="a0000000-0000-4000-8000-000000000001"]',
					// a system input from X left out with its emptied Inputs
					'//default:IED[@name="P1"]//default:LN0[not(default:Inputs)]',
					// a device input from X written without its source
					'//default:ExtRef[@intAddr="FromX"][@desc="device input from x"][@pDO="Ind"][@pLN="GGIO"][@uuid="a0000000-0000-4000-8000-000000000041"][not(@iedName)][not(@ldInst)][not(@srcCBName)][not(@serviceType)][not(@lnUuid)][not(@srcCBUuid)]',
					'//default:ExtRef[@intAddr="FromXNoDesc"][not(@iedName)]',
					// a device input from Q kept as it is
					'//default:ExtRef[@intAddr="FromQ"][@iedName="Q"][@srcCBName="QGoose"][@lnUuid="b0000000-0000-4000-8000-000000000024"][@srcCBUuid="b0000000-0000-4000-8000-000000000031"]',
					// a device input from a Q of another project (its uuids naming nothing in P): written without its source
					'//default:ExtRef[@intAddr="FromOtherQ"][not(@iedName)][not(@lnUuid)][not(@srcCBUuid)]',
					'//default:ExtRef[@intAddr="SelfIn"][@iedName="P1"]',
					// an output to X kept, its binding cleared
					'//default:ExtCtrl[@desc="output to x"][@uuid="a0000000-0000-4000-8000-000000000051"][not(@iedName)][not(@lnUuid)]',
					// receivers and report clients: X left out, Q kept
					'//default:IED[@name="P1"]//default:GSEControl[count(default:IEDName)=1]/default:IEDName[.="Q"]',
					'//default:IED[@name="P1"]//default:RptEnabled[count(default:ClientLN)=1]/default:ClientLN[@iedName="Q"]',
					// a KDC and a supervision naming X kept
					'//default:IED[@name="P1"]/default:KDC[@iedName="X"]',
					'//default:IED[@name="P1"]//default:LN[@lnClass="LGOS"]/default:DOI[@name="GoCBRef"]',
				],
			},
		// iidFixedOwnedElsewhere: P1 engRight fix, owner Other
		// iidWhoseOutputHoldsNothingElse: iidBound, its output to X holding nothing but its binding
		'the IID of P1 whose output to X holds nothing but its binding into P holding Q → the output not written, its Outputs with it':
			{
				sourceXml: iidWhoseOutputHoldsNothingElse,
				targetXml: projectOnW1WithQ,
				expectedWarnings: [
					'ied-reference-dangling X',
					'ied-reference-left-out X',
					'ied-reference-left-out X',
					'input-bound-outside Q',
					'input-incomplete desc',
					'input-removed X',
					'input-removed X',
					'input-unbound Q',
					'input-unbound X',
					'input-unbound X',
					'supervision-source-absent',
				],
				expectedNotReported: ['system input from x'],
				expectedQueries: ['//default:IED[@name="P1"]//default:LN[@lnClass="PTOC"]'],
				unexpectedQueries: [
					'//default:ExtCtrl[@uuid="a0000000-0000-4000-8000-000000000051"]',
					'//default:IED[@name="P1"]//default:LN[@lnClass="PTOC"]/default:Outputs',
				],
			},
		'the IID of P1 with the fix right, owned by another project → placed with neither, both listed':
			{
				sourceXml: iidFixedOwnedElsewhere,
				targetXml: projectEmpty,
				expectedWarnings: ['ied-ownership-taken engRight=fix owner=Other'],
				expectedQueries: ['/default:SCL/default:IED[@name="P1"][not(@engRight)][not(@owner)]'],
			},
		// iidDataflowNoOwner: P1 engRight dataflow, no owner
		'the IID of P1 with the dataflow right and no owner → placed without the right, listed': {
			sourceXml: iidDataflowNoOwner,
			targetXml: projectEmpty,
			expectedWarnings: ['ied-ownership-taken engRight=dataflow'],
			expectedQueries: ['/default:SCL/default:IED[@name="P1"][not(@engRight)][not(@owner)]'],
		},
		// iidFullOwnedByP: P1 engRight full, owner P (the project's Header id)
		'the IID of P1 with the full right, owned by the project → placed as it is, nothing listed': {
			sourceXml: iidFullOwnedByP,
			targetXml: projectEmpty,
			expectedWarnings: [],
			expectedQueries: ['/default:SCL/default:IED[@name="P1"][@engRight="full"][@owner="P"]'],
		},
		// iidWithSubstation: P1 with a Substation S1 the project holds by its uuid
		'the IID of P1 with a substation the project holds by uuid → placed, its substation not placed and listed':
			{
				sourceXml: iidWithSubstation,
				targetXml: projectWithIidSubstation,
				expectedWarnings: ['process-section-not-placed'],
				expectedQueries: [
					'/default:SCL[count(default:IED)=1][count(default:Substation)=1]/default:IED[@name="P1"][@uuid="a0000000-0000-4000-8000-000000000010"]',
				],
			},
		// iidFullOwnedByP: P1; projectWithAnotherP1: another P1 (uuids of its own)
		'the IID of P1 where P1 is taken, P1_A chosen → the report asks for a name, placed as P1_A': {
			sourceXml: iidFullOwnedByP,
			targetXml: projectWithAnotherP1,
			decision: { action: 'accept', values: { name: 'P1_A' } },
			expectedGroup: {
				requiresDecision: 'name-taken',
				needsName: { taken: 'P1', proposal: 'P1_1' },
			},
			expectedWarnings: [],
			expectedQueries: [
				'/default:SCL[count(default:IED)=2]/default:IED[@name="P1_A"][@uuid="a0000000-0000-4000-8000-000000000010"]',
			],
		},
		// iidFullOwnedByP: P1; projectWithAnotherP1: another P1 (uuids of its own)
		'the IID of P1 where P1 is taken, accepted with no name → refused IED_NAME_TAKEN, nothing written':
			{
				sourceXml: iidFullOwnedByP,
				targetXml: projectWithAnotherP1,
				expectedGroup: {
					requiresDecision: 'name-taken',
					needsName: { taken: 'P1', proposal: 'P1_1' },
				},
				expectedWarnings: [],
				expectedRefusal: { key: 'IED_NAME_TAKEN', meta: { name: 'P1' } },
				expectedQueries: [
					'/default:SCL[count(default:IED)=1]/default:IED[@uuid="b0000000-0000-4000-8000-000000000010"]',
				],
			},
	}

	async function act({
		project,
		target,
		testCase,
	}: SclTest.ActParams<PlacementCase>): Promise<SclTest.ActResult> {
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
		// an IID's IED keeps its identity: placed as a fork
		const scenario = await target.query.lifecycle.scenarioOf.ied({
			sourceQuery,
			ref: lifecycle.ref,
		})
		expect(scenario).toEqual({ scenario: 'fork', sameFile: false })
		const report = await target.query.lifecycle.report(lifecycle)
		const [iedGroup] = report.instances.flatMap((instance) => instance.groups)
		if (!iedGroup) throw new Error('the report lists no IED group')
		expect({
			...(iedGroup.requiresDecision ? { requiresDecision: iedGroup.requiresDecision } : {}),
			...(iedGroup.needsName ? { needsName: iedGroup.needsName } : {}),
		}).toEqual(testCase.expectedGroup ?? {})
		expect((report.warnings ?? []).map(describeWarning).sort()).toEqual(testCase.expectedWarnings)
		const notReported = await sourceIdsByDesc({
			sourceQuery,
			descs: testCase.expectedNotReported ?? [],
		})
		expect(reportedSourceIds(report).filter((id) => notReported.has(id))).toEqual([])
		const refusal = await target
			.transaction(async function applyIed(tx) {
				await tx.lifecycle.apply({
					...lifecycle,
					report,
					resolution: { decisions: new Map([[iedGroup.id, testCase.decision ?? 'accept']]) },
				})
			})
			.then(
				() => undefined,
				(error: unknown) => toDialecteError(error),
			)
		expect(refusal && { key: refusal.key, meta: refusal.meta }).toEqual(testCase.expectedRefusal)
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

type RefusalCase = SclTest.BaseXmlTestCase & {
	expectedRefusal: { key: string; meta: Record<string, unknown> }
}

// What the project already holds of an IID's IED by uuid is refused before its name is read, report and scenarioOf
// alike, nothing written: the IED's uuid, or a uuid of anything the placement writes.
describe('query.lifecycle.report - the IED of an IID the project holds by uuid', () => {
	const testCases: SclTest.TestCases<RefusalCase> = {
		// iidFullOwnedByP: P1 (uuid a...0010); projectWithIidUuidAsP9: P9 carrying that uuid
		'the project holds the IED uuid under another name → refused already-in-project': {
			sourceXml: iidFullOwnedByP,
			targetXml: projectWithIidUuidAsP9,
			expectedRefusal: {
				key: 'OPTION_NOT_AVAILABLE',
				meta: { option: 'scenario', value: 'fork', reason: 'already-in-project' },
			},
			expectedQueries: ['/default:SCL[count(default:IED)=1]/default:IED[@name="P9"]'],
		},
		// projectWithIidUuidAsP1: P1 carrying the uuid of the IID's P1: the uuid decides, no name asked
		'the project holds the IED uuid under the same name → refused already-in-project, no name asked':
			{
				sourceXml: iidFullOwnedByP,
				targetXml: projectWithIidUuidAsP1,
				expectedRefusal: {
					key: 'OPTION_NOT_AVAILABLE',
					meta: { option: 'scenario', value: 'fork', reason: 'already-in-project' },
				},
				expectedQueries: ['/default:SCL[count(default:IED)=1]'],
			},
		// projectWithIidLnUuid: Z's LN0 carries the uuid of the IID's LN0
		'the project holds a logical node uuid of the IID → refused, the held element named': {
			sourceXml: iidFullOwnedByP,
			targetXml: projectWithIidLnUuid,
			expectedRefusal: {
				key: 'OPTION_NOT_AVAILABLE',
				meta: {
					option: 'scenario',
					value: 'fork',
					reason: 'already-in-project',
					held: { tagName: 'LN0', path: expect.any(String) },
				},
			},
			expectedQueries: ['/default:SCL[count(default:IED)=1]/default:IED[@name="Z"]'],
		},
	}

	async function act({
		project,
		target,
		testCase,
	}: SclTest.ActParams<RefusalCase>): Promise<SclTest.ActResult> {
		if (!target) throw new Error('target required')
		const sourceQuery = await importSource({
			project,
			xml: testCase.sourceXml,
			fileName: IID_FILE_NAME,
		})
		const ref = await onlyIed({ sourceQuery })
		const lifecycle = {
			verb: 'ied',
			sourceQuery,
			ref,
			anchor: await projectRoot(target.query),
			scenario: 'fork',
		} as const
		const refusal = await target.query.lifecycle.report(lifecycle).then(
			() => undefined,
			(error: unknown) => toDialecteError(error),
		)
		expect(refusal && { key: refusal.key, meta: refusal.meta }).toEqual(testCase.expectedRefusal)
		const answer = await target.query.lifecycle.scenarioOf.ied({ sourceQuery, ref })
		// the check's meta lacks the reason the thrown error adds to it
		const { reason, ...checkMeta } = testCase.expectedRefusal.meta
		expect(answer).toMatchObject({
			refused: { code: testCase.expectedRefusal.key, reason, meta: checkMeta },
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

/** A report warning as one line: its code, then what it names (an IED, the attributes missing, the ownership dropped). */
function describeWarning(warning: NonNullable<DiffReport['warnings']>[number]): string {
	const named = warning as {
		iedName?: string
		missing?: string[]
		engRight?: string
		owner?: string
	}
	return [
		warning.code,
		named.iedName,
		...(named.missing ?? []),
		named.engRight === undefined ? undefined : `engRight=${named.engRight}`,
		named.owner === undefined ? undefined : `owner=${named.owner}`,
	]
		.filter((part) => part !== undefined)
		.join(' ')
}

/** The source ids of every node of the report: its instances' trees and their groups. */
function reportedSourceIds(report: DiffReport): string[] {
	const pending: DiffNode[] = report.instances.flatMap((instance) => [
		instance.tree,
		...instance.groups.flatMap((group) => [group.primary, ...group.companions]),
	])
	const ids: string[] = []
	while (pending.length > 0) {
		const node = pending.pop() as DiffNode
		if (node.sourceRef?.id) ids.push(node.sourceRef.id)
		pending.push(...node.children)
	}
	return ids
}

/** The ids of the source's inputs and outputs of these descriptions. */
async function sourceIdsByDesc(params: {
	sourceQuery: Awaited<ReturnType<typeof importSource>>
	descs: readonly string[]
}): Promise<Set<string>> {
	const { sourceQuery, descs } = params
	if (descs.length === 0) return new Set()
	const records = [
		...(await sourceQuery.getRecordsByTagName('ExtRef')),
		...(await sourceQuery.getRecordsByTagName('ExtCtrl')),
	]
	return new Set(
		records
			.filter((record) =>
				descs.includes(readAttribute({ record, name: 'desc', defaults: 'none' }) ?? ''),
			)
			.map((record) => record.id),
	)
}
