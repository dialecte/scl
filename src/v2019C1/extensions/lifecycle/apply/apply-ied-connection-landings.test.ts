import icdThreeAccessPoints from '../instantiate/transaction/fixtures/icd-p1-three-access-points-on-w1-and-pb1.xml?raw'
import projectHoldingDefaultSubnet from '../instantiate/transaction/fixtures/project-west-holding-default-subnet.xml?raw'
import projectHoldingW1AndDefaultSubnet from '../instantiate/transaction/fixtures/project-west-holding-w1-and-default-subnet.xml?raw'
import projectWithoutCommunication from '../instantiate/transaction/fixtures/project-west-without-communication.xml?raw'
import { importSource, onlyIed, projectRoot } from './ied-placement-test-steps'

import { toDialecteError } from '@dialecte/core'
import { describe, expect } from 'vitest'

import {
	communicationListed,
	landingOptions,
} from '@/v2019C1/extensions/lifecycle/instantiate/transaction/connection-landings-test-steps'
import { readAttribute } from '@/v2019C1/helpers'
import { runSclTestCases } from '@/v2019C1/test'

import type { Config, Scl } from '@/v2019C1/config'
import type { DiffReport } from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { LandingChoice } from '@/v2019C1/extensions/lifecycle/instantiate/transaction/connection-landings-test-steps.types'
import type { SclTest } from '@/v2019C1/test'
import type * as Core from '@dialecte/core'

/** What the consumer asks of the connections of the placed IED, by access point name. */
type Options = { landings: Record<string, LandingChoice>; leftOut: string[] }

type AppliedCase = SclTest.BaseXmlTestCase & {
	/** The options the report is made with. */
	reported: Options
	/** The options it is applied with. */
	applied: Options
}

type RefusedCase = AppliedCase & {
	/** The field of the report's target the apply refuses. */
	field: 'connectionLandings' | 'leftOut'
}

const ON_DEFAULT_SUBNET: LandingChoice = { existing: { name: 'Default_Subnet' } }

// A report made with landings is applied with them: the connections are written where the report was made for, whatever
// the order the landings are given in.
describe('tx.lifecycle.apply - the connections of a placed IED, landed', () => {
	const testCases: SclTest.TestCases<AppliedCase> = {
		// the ICD: AP1 and AP2 on W1, AP3 on PB1; the project holds Default_Subnet only
		'a report made with AP1 on Default_Subnet, applied with it → AP1 connected under Default_Subnet, W1 added holding AP2 only':
			{
				sourceXml: icdThreeAccessPoints,
				targetXml: projectHoldingDefaultSubnet,
				reported: { landings: { AP1: ON_DEFAULT_SUBNET }, leftOut: [] },
				applied: { landings: { AP1: ON_DEFAULT_SUBNET }, leftOut: [] },
				expectedQueries: [
					'/default:SCL/default:Communication[count(default:SubNetwork)=3][count(default:SubNetwork/default:ConnectedAP[@iedName][@apName])=4]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="Default_Subnet"][count(default:ConnectedAP)=2]/default:ConnectedAP[@iedName="TEMPLATE"][@apName="AP1"][@apUuid=//default:IED[@name="TEMPLATE"]/default:AccessPoint[@name="AP1"]/@uuid]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="W1"][count(default:ConnectedAP)=1]/default:ConnectedAP[@apName="AP2"]',
				],
				unexpectedQueries: ['//default:SubNetwork[@name="W1"]/default:ConnectedAP[@apName="AP1"]'],
			},
		'a report made with AP1 on Default_Subnet and AP3 on a new Station_Bus, applied with the two given in another order → the same connections written':
			{
				sourceXml: icdThreeAccessPoints,
				targetXml: projectHoldingDefaultSubnet,
				reported: {
					landings: { AP1: ON_DEFAULT_SUBNET, AP3: { create: { name: 'Station_Bus' } } },
					leftOut: [],
				},
				applied: {
					landings: { AP3: { create: { name: 'Station_Bus' } }, AP1: ON_DEFAULT_SUBNET },
					leftOut: [],
				},
				expectedQueries: [
					'/default:SCL/default:Communication[count(default:SubNetwork)=3][count(default:SubNetwork/default:ConnectedAP[@iedName][@apName])=4]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="Default_Subnet"][count(default:ConnectedAP)=2]/default:ConnectedAP[@apName="AP1"][@apUuid=//default:IED[@name="TEMPLATE"]/default:AccessPoint[@name="AP1"]/@uuid]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="Station_Bus"][count(default:ConnectedAP)=1]/default:ConnectedAP[@apName="AP3"][@apUuid=//default:IED[@name="TEMPLATE"]/default:AccessPoint[@name="AP3"]/@uuid]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="W1"][count(default:ConnectedAP)=1]/default:ConnectedAP[@apName="AP2"]',
				],
			},
		'a report made with AP2 and AP3 left out, applied with the two given in another order → only AP1 written, under W1':
			{
				sourceXml: icdThreeAccessPoints,
				targetXml: projectHoldingDefaultSubnet,
				reported: { landings: {}, leftOut: ['AP2', 'AP3'] },
				applied: { landings: {}, leftOut: ['AP3', 'AP2'] },
				expectedQueries: [
					'/default:SCL/default:Communication[count(default:SubNetwork)=2][count(default:SubNetwork/default:ConnectedAP[@iedName][@apName])=2]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="W1"][count(default:ConnectedAP)=1]/default:ConnectedAP[@apName="AP1"][@apUuid=//default:IED[@name="TEMPLATE"]/default:AccessPoint[@name="AP1"]/@uuid]',
				],
				unexpectedQueries: [
					'//default:SubNetwork[@name="PB1"]',
					'//default:ConnectedAP[@apName="AP2"]',
				],
			},
	}

	async function act(params: SclTest.ActParams<AppliedCase>): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const sourceQuery = await importSource({ project, xml: testCase.sourceXml, fileName: 'P1.icd' })
		const ref = await onlyIed({ sourceQuery })
		const anchor = await projectRoot(target.query)
		const base = { verb: 'ied', sourceQuery, ref, anchor } as const
		// built through variables: the options are not yet on the verbs' parameters
		const reportedFor = {
			...base,
			...(await landingOptions({ sourceQuery, targetQuery: target.query, ...testCase.reported })),
		} as const
		const appliedFor = {
			...base,
			...(await landingOptions({ sourceQuery, targetQuery: target.query, ...testCase.applied })),
		} as const
		const report = await target.query.lifecycle.report(reportedFor)
		await target.transaction(async function applyIed(tx) {
			await tx.lifecycle.apply({ ...appliedFor, report })
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

// A report is applied with the landings and the left-out it was made with: other ones are refused before anything is
// written, naming the field.
describe('tx.lifecycle.apply - the connections of a placed IED, other options than the report was made with', () => {
	const testCases: SclTest.TestCases<RefusedCase> = {
		'a report made with AP1 on Default_Subnet, applied with AP1 on a new Station_Bus → refused, connectionLandings, nothing staged':
			{
				sourceXml: icdThreeAccessPoints,
				targetXml: projectHoldingDefaultSubnet,
				reported: { landings: { AP1: ON_DEFAULT_SUBNET }, leftOut: [] },
				applied: { landings: { AP1: { create: { name: 'Station_Bus' } } }, leftOut: [] },
				field: 'connectionLandings',
			},
		'a report made with AP1 on Default_Subnet, applied with no landing → refused, connectionLandings, nothing staged':
			{
				sourceXml: icdThreeAccessPoints,
				targetXml: projectHoldingDefaultSubnet,
				reported: { landings: { AP1: ON_DEFAULT_SUBNET }, leftOut: [] },
				applied: { landings: {}, leftOut: [] },
				field: 'connectionLandings',
			},
		'a report made with AP3 left out, applied with AP2 left out → refused, leftOut, nothing staged':
			{
				sourceXml: icdThreeAccessPoints,
				targetXml: projectHoldingDefaultSubnet,
				reported: { landings: {}, leftOut: ['AP3'] },
				applied: { landings: {}, leftOut: ['AP2'] },
				field: 'leftOut',
			},
	}

	async function act(params: SclTest.ActParams<RefusedCase>): Promise<void> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const sourceQuery = await importSource({ project, xml: testCase.sourceXml, fileName: 'P1.icd' })
		const ref = await onlyIed({ sourceQuery })
		const anchor = await projectRoot(target.query)
		const base = { verb: 'ied', sourceQuery, ref, anchor } as const
		const reportedFor = {
			...base,
			...(await landingOptions({ sourceQuery, targetQuery: target.query, ...testCase.reported })),
		} as const
		const appliedFor = {
			...base,
			...(await landingOptions({ sourceQuery, targetQuery: target.query, ...testCase.applied })),
		} as const
		const report = await target.query.lifecycle.report(reportedFor)
		const outcome = await target.transaction(async function applyOther(tx) {
			const refusal = await tx.lifecycle.apply({ ...appliedFor, report }).then(
				() => undefined,
				(error: unknown) => toDialecteError(error),
			)
			return { refusal, staged: tx.getStagedOperations().length }
		})
		expect({
			key: outcome.refusal?.key,
			meta: outcome.refusal?.meta,
			staged: outcome.staged,
		}).toEqual({
			key: 'REPORT_TARGET_MISMATCH',
			meta: { field: testCase.field },
			staged: 0,
		})
	}

	runSclTestCases.withoutExport({ testCases, act })
})

type ReportedCase = SclTest.BaseXmlTestCase & {
	options: Options
	/** What the report's Communication companions list (see `communicationListed`). */
	expectedCommunication: string[]
	/** The `connection-landing-type-differs` warnings: the access point of the connection and the subnetwork it lands on. */
	expectedTypeWarnings: string[]
}

// What a report lists of the connections of a placed IED is what the apply then writes: each landing where it lands,
// a subnetwork the placement adds under the name it is landed with.
describe('tx.lifecycle.report - the connections of a placed IED, landed', () => {
	const testCases: SclTest.TestCases<ReportedCase> = {
		// the ICD: AP1 and AP2 on W1 (8-MMS), AP3 on PB1 (IP); the project holds Default_Subnet (8-MMS)
		'AP1 landed on Default_Subnet → AP1 added under Default_Subnet, W1 added holding AP2 only, PB1 added':
			{
				sourceXml: icdThreeAccessPoints,
				targetXml: projectHoldingDefaultSubnet,
				options: { landings: { AP1: ON_DEFAULT_SUBNET }, leftOut: [] },
				expectedCommunication: [
					'Communication',
					'W1 added: 1 connections added with settings',
					'PB1 added: 1 connections added',
					'Default_Subnet unchanged: 1 connections added',
				],
				expectedTypeWarnings: [],
				expectedQueries: [
					'/default:SCL/default:Communication/default:SubNetwork[@name="Default_Subnet"][count(default:ConnectedAP)=2]/default:ConnectedAP[@apName="AP1"]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="W1"][count(default:ConnectedAP)=1]/default:ConnectedAP[@apName="AP2"]',
				],
			},
		'AP1 and AP2 created on Station_Bus → one Station_Bus added holding both, named and typed as landed, with no settings, PB1 added':
			{
				sourceXml: icdThreeAccessPoints,
				targetXml: projectHoldingDefaultSubnet,
				options: {
					landings: {
						AP1: { create: { name: 'Station_Bus' } },
						AP2: { create: { name: 'Station_Bus' } },
					},
					leftOut: [],
				},
				expectedCommunication: [
					'Communication',
					'W1 added: 2 connections added name W1 → Station_Bus',
					'PB1 added: 1 connections added',
				],
				expectedTypeWarnings: [],
				expectedQueries: [
					'/default:SCL/default:Communication[count(default:SubNetwork)=3]',
					'/default:SCL/default:Communication/default:SubNetwork[@name="Station_Bus"][@type="8-MMS"][not(default:BitRate)][count(default:ConnectedAP)=2]',
				],
				unexpectedQueries: ['//default:SubNetwork[@name="W1"]'],
			},
		'no Communication in the project, every connection left out → no Communication listed, none written':
			{
				sourceXml: icdThreeAccessPoints,
				targetXml: projectWithoutCommunication,
				options: { landings: {}, leftOut: ['AP1', 'AP2', 'AP3'] },
				expectedCommunication: [],
				expectedTypeWarnings: [],
				expectedQueries: [
					'/default:SCL[count(default:Communication)=0]/default:IED[@name="TEMPLATE"]',
				],
			},
		// W1 is the project's own; AP3 (PB1, IP) is landed on the W1 (8-MMS) that AP1 and AP2 also default into
		'AP3 landed on the project W1, where AP1 and AP2 default → one W1 listing the three connections, PB1 not added, a type warning':
			{
				sourceXml: icdThreeAccessPoints,
				targetXml: projectHoldingW1AndDefaultSubnet,
				options: { landings: { AP3: { existing: { name: 'W1' } } }, leftOut: [] },
				expectedCommunication: ['Communication', 'W1 unchanged: 3 connections added'],
				expectedTypeWarnings: ['AP3 on W1'],
				expectedQueries: [
					'/default:SCL/default:Communication[count(default:SubNetwork)=2]/default:SubNetwork[@name="W1"][count(default:ConnectedAP)=4]',
				],
				unexpectedQueries: ['//default:SubNetwork[@name="PB1"]'],
			},
		'AP3 landed on Default_Subnet, which is of another type → AP3 added under Default_Subnet, a type warning':
			{
				sourceXml: icdThreeAccessPoints,
				targetXml: projectHoldingDefaultSubnet,
				options: { landings: { AP3: ON_DEFAULT_SUBNET }, leftOut: [] },
				expectedCommunication: [
					'Communication',
					'W1 added: 2 connections added with settings',
					'Default_Subnet unchanged: 1 connections added',
				],
				expectedTypeWarnings: ['AP3 on Default_Subnet'],
				expectedQueries: [
					'/default:SCL/default:Communication/default:SubNetwork[@name="Default_Subnet"][count(default:ConnectedAP)=2]/default:ConnectedAP[@apName="AP3"]',
				],
				unexpectedQueries: ['//default:SubNetwork[@name="PB1"]'],
			},
	}

	async function act(params: SclTest.ActParams<ReportedCase>): Promise<SclTest.ActResult> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const sourceQuery = await importSource({ project, xml: testCase.sourceXml, fileName: 'P1.icd' })
		const ref = await onlyIed({ sourceQuery })
		const anchor = await projectRoot(target.query)
		const options = await landingOptions({
			sourceQuery,
			targetQuery: target.query,
			...testCase.options,
		})
		const lifecycle = { verb: 'ied', sourceQuery, ref, anchor, ...options } as const
		const report = await target.query.lifecycle.report(lifecycle)
		const communication = await communicationListed({
			report,
			sourceQuery,
			targetQuery: target.query,
		})
		const typeWarnings = await typeWarningsListed({
			report,
			sourceQuery,
			targetQuery: target.query,
		})
		expect(communication).toEqual(testCase.expectedCommunication)
		expect(typeWarnings).toEqual(testCase.expectedTypeWarnings)
		await target.transaction(async function applyIed(tx) {
			await tx.lifecycle.apply({ ...lifecycle, report })
		})
		return { assertOn: 'target' }
	}

	runSclTestCases.withExport({ testCases, act })
})

/** The shape of the warning a landing on a subnetwork of another type gets. */
type TypeWarning = { connection: Scl.Ref<'ConnectedAP'>; subNetwork: Scl.Ref<'SubNetwork'> }

type RefusedReportCase = SclTest.BaseXmlTestCase & { options: Options; reason: string }

// A report is refused for the landings an apply would refuse, before anything is listed.
describe('tx.lifecycle.report - a landing the placement would refuse', () => {
	const testCases: SclTest.TestCases<RefusedReportCase> = {
		'AP1 created on W1, the project holding W1 → refused name-taken': {
			sourceXml: icdThreeAccessPoints,
			targetXml: projectHoldingW1AndDefaultSubnet,
			options: { landings: { AP1: { create: { name: 'W1' } } }, leftOut: [] },
			reason: 'name-taken',
		},
	}

	async function act(params: SclTest.ActParams<RefusedReportCase>): Promise<void> {
		const { project, target, testCase } = params
		if (!target) throw new Error('target required')
		const sourceQuery = await importSource({ project, xml: testCase.sourceXml, fileName: 'P1.icd' })
		const ref = await onlyIed({ sourceQuery })
		const anchor = await projectRoot(target.query)
		const options = await landingOptions({
			sourceQuery,
			targetQuery: target.query,
			...testCase.options,
		})
		const lifecycle = { verb: 'ied', sourceQuery, ref, anchor, ...options } as const
		const refusal = await target.query.lifecycle.report(lifecycle).then(
			() => undefined,
			(error: unknown) => toDialecteError(error),
		)
		expect({
			key: refusal?.key,
			reason: (refusal?.meta as { reason?: string } | undefined)?.reason,
		}).toEqual({
			key: 'CONNECTION_LANDING_REFUSED',
			reason: testCase.reason,
		})
	}

	runSclTestCases.withoutExport({ testCases, act })
})

/**
 * The `connection-landing-type-differs` warnings of a report: "<access point> on <subnetwork>", the connection read in
 * the source and the subnetwork in the project.
 */
async function typeWarningsListed(params: {
	report: DiffReport
	sourceQuery: Core.Query<Config>
	targetQuery: Core.Query<Config>
}): Promise<string[]> {
	const { report, sourceQuery, targetQuery } = params
	// the warning is not yet a member of `ReportWarning`: read through the shape the design gives it
	const warnings = (report.warnings ?? []).flatMap((warning) =>
		(warning as { code: string }).code === 'connection-landing-type-differs'
			? [warning as unknown as TypeWarning]
			: [],
	)
	return Promise.all(
		warnings.map(async function listWarning(warning) {
			const connection = await sourceQuery.getRecord(warning.connection)
			const subNetwork = await targetQuery.getRecord(warning.subNetwork)
			if (!connection || !subNetwork)
				return expect.fail('the warning names an element no document holds')
			return `${readAttribute({ record: connection, name: 'apName' })} on ${readAttribute({ record: subNetwork, name: 'name' })}`
		}),
	)
}
