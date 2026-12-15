import { reportOrFail } from '../ied-template-base-test-steps'

import { toDialecteError } from '@dialecte/core'
import { expect } from 'vitest'

import { apply } from '@/v2019C1/extensions/lifecycle/apply/apply'
import {
	importSource,
	onlyIed,
	projectRoot,
} from '@/v2019C1/extensions/lifecycle/apply/ied-placement-test-steps'
import { allGroups } from '@/v2019C1/extensions/lifecycle/engine/diff'
import { report } from '@/v2019C1/extensions/lifecycle/report/report'
import { readAttribute } from '@/v2019C1/helpers'
import { countDocumentQueryReads, countQueryReads } from '@/v2019C1/test/count-query-reads'

import type { Config, Scl } from '@/v2019C1/config'
import type { DecisionPolicy } from '@/v2019C1/extensions/lifecycle/engine/decision-policy.types'
import type {
	DecisionGroup,
	DecisionMap,
	DiffReport,
} from '@/v2019C1/extensions/lifecycle/engine/diff.types'
import type { SclTest } from '@/v2019C1/test'
import type * as Core from '@dialecte/core'

/**
 * The update of P1 from an IID as the report and the apply are asked it: a fork on the project, its IED named P1 the
 * one named. The IID is imported under an IID's name.
 */
export async function iidUpdateOfP1(params: {
	project: SclTest.ActParams<SclTest.BaseXmlTestCase>['project']
	target: NonNullable<SclTest.ActParams<SclTest.BaseXmlTestCase>['target']>
	sourceXml: string
}): Promise<{
	verb: 'ied'
	scenario: 'fork'
	sourceQuery: Core.Query<Config>
	ref: Scl.Ref<'IED'>
	anchor: Scl.Ref<'SCL'>
	targetInstance: Scl.Ref<'IED'>
}> {
	const { project, target, sourceXml } = params
	const sourceQuery = await importSource({ project, xml: sourceXml, fileName: 'P1.iid' })
	const ref = await onlyIed({ sourceQuery })
	const anchor = await projectRoot(target.query)
	const [p1] = await target.query.findByAttributes({ tagName: 'IED', attributes: { name: 'P1' } })
	const targetInstance: Scl.Ref<'IED'> = { tagName: 'IED', id: p1?.id ?? 'P1' }
	return { verb: 'ied', scenario: 'fork', sourceQuery, ref, anchor, targetInstance }
}

/**
 * Each group of the report as the consumer reads it, sorted by its change, tag, `type` and holder: its change and tag, the `type` of the
 * address value, where the IID gives it (the access point of a connection, or the control block of a GSE or an SMV),
 * the project's connection it changes (by its record id, for a value the project holds), its text change, the action
 * suggested, the reason it waits, if any, and who owns the change (`owners`, `flags` what the IED tool may not change).
 */
export async function groupSummaries(params: {
	report: DiffReport
	sourceQuery: Core.Query<Config>
	targetQuery: Core.Query<Config>
}): Promise<Record<string, unknown>[]> {
	const { report: made, sourceQuery, targetQuery } = params
	const summaries: { key: string; summary: Record<string, unknown> }[] = []
	for (const group of allGroups(made)) {
		const { primary } = group
		const on = primary.sourceRef
			? await holderOf({ query: sourceQuery, ref: primary.sourceRef })
			: undefined
		const connection = primary.instanceRef
			? await connectionOf({ query: targetQuery, ref: primary.instanceRef })
			: undefined
		const summary: Record<string, unknown> = {
			line: `${group.change} ${primary.tagName}`,
			...(on && { type: on.type, on: on.holder }),
			...(connection && { connection }),
			...(primary.textChange && {
				text: { before: primary.textChange.before, after: primary.textChange.after },
			}),
			suggested: group.suggestedAction,
			...(group.requiresDecision && { waits: group.requiresDecision }),
			owners: group.ownership?.owners,
			flags: group.ownership?.iedToolMayNot,
		}
		summaries.push({ key: `${summary.line} ${on?.type} ${on?.holder}`, summary })
	}
	return summaries
		.sort((one, other) => one.key.localeCompare(other.key))
		.map((entry) => entry.summary)
}

/** The IEDs a group lists as subscribing the control block its change addresses, as the report gives them. */
export function subscribersOf(group: DecisionGroup | undefined): unknown {
	if (!group || !('subscribedBy' in group)) return undefined
	return group.subscribedBy
}

/**
 * The warnings of the report as given, a `source` connection of the IID named by its access point
 * (`ConnectedAP <access point>`): the IID's record ids are its import's.
 */
export async function warningSummaries(params: {
	report: DiffReport
	sourceQuery: Core.Query<Config>
}): Promise<Record<string, unknown>[]> {
	const summaries: Record<string, unknown>[] = []
	for (const warning of params.report.warnings ?? []) {
		const named = 'source' in warning ? warning.source : undefined
		const source =
			named?.tagName === 'ConnectedAP' && named.id
				? await params.sourceQuery.any.getRecord({ tagName: 'ConnectedAP', id: named.id })
				: undefined
		summaries.push({
			...warning,
			...(source && { source: `ConnectedAP ${readAttribute({ record: source, name: 'apName' })}` }),
		})
	}
	return summaries
}

/** One decision for every group of the report. */
export function everyGroup(params: {
	report: DiffReport
	decision: 'accept' | 'skip'
}): DecisionMap {
	return new Map(allGroups(params.report).map((group) => [group.id, params.decision]))
}

/** Each group accepted when the value it changes is the address of a connection, skipped when it is a GSE's or an SMV's. */
export async function acceptingConnectionAddresses(params: {
	report: DiffReport
	sourceQuery: Core.Query<Config>
}): Promise<DecisionMap> {
	const { report: made, sourceQuery } = params
	const decisions: DecisionMap = new Map()
	for (const group of allGroups(made)) {
		const on = group.primary.sourceRef
			? await holderOf({ query: sourceQuery, ref: group.primary.sourceRef })
			: undefined
		decisions.set(group.id, on?.holder.startsWith('ConnectedAP') ? 'accept' : 'skip')
	}
	return decisions
}

/** The report of the update, the reads it makes of the project counted: its own reads, and those with its `any`. */
export async function countedReport(params: {
	target: NonNullable<SclTest.ActParams<SclTest.BaseXmlTestCase>['target']>
	update: Awaited<ReturnType<typeof iidUpdateOfP1>>
}): Promise<{ report: DiffReport; reads: { own: number; document: number } }> {
	const all = countDocumentQueryReads(params.target.query)
	const own = countQueryReads(all.query)
	const made = await report(own.query, params.update)
	return { report: made, reads: { own: own.reads.length, document: all.calls().length } }
}

/** The apply of the report, every group accepted, the reads it makes of the project counted as `countedReport` counts. */
export async function countedApply(params: {
	target: NonNullable<SclTest.ActParams<SclTest.BaseXmlTestCase>['target']>
	update: Awaited<ReturnType<typeof iidUpdateOfP1>>
	report: DiffReport
}): Promise<{ own: number; document: number }> {
	const { target, update, report: made } = params
	const decisions = everyGroup({ report: made, decision: 'accept' })
	return target
		.transaction(async function applyCounted(tx) {
			const all = countDocumentQueryReads(tx)
			const own = countQueryReads(all.query)
			await apply(own.query, { ...update, report: made, resolution: { decisions } })
			return { own: own.reads.length, document: all.calls().length }
		})
		.catch(function refused(error: unknown): never {
			return expect.fail(`the apply was refused: ${String(error)}`)
		})
}

/**
 * The report of an update of P1 from the case's IID, its groups and, when `warnings`, its warnings asserted, then its
 * apply with every group accepted or skipped, with no decision (`none`), or with the connections' addresses alone
 * accepted (`connection-addresses`); refused with `refusal` when given.
 */
export async function reportAndApply(params: {
	project: SclTest.ActParams<SclTest.BaseXmlTestCase>['project']
	target: NonNullable<SclTest.ActParams<SclTest.BaseXmlTestCase>['target']>
	testCase: {
		sourceXml: string
		decisionPolicy?: DecisionPolicy
		expectedGroups?: unknown
		expectedWarnings?: unknown
	}
	decide: 'accept' | 'skip' | 'none' | 'connection-addresses'
	warnings: boolean
	/** The key the apply is refused with, when it is. */
	refusal?: string
}): Promise<void> {
	const { project, target, testCase, decide } = params
	const update = await iidUpdateOfP1({ project, target, sourceXml: testCase.sourceXml })
	const made = await reportOrFail(
		target.query.lifecycle.report({ ...update, decisionPolicy: testCase.decisionPolicy }),
	)
	const groups = await groupSummaries({
		report: made,
		sourceQuery: update.sourceQuery,
		targetQuery: target.query,
	})
	expect(groups).toEqual(testCase.expectedGroups)
	if (params.warnings) {
		const warnings = await warningSummaries({ report: made, sourceQuery: update.sourceQuery })
		expect(warnings).toEqual(testCase.expectedWarnings)
	}
	const decisions = await decisionsOf({ report: made, sourceQuery: update.sourceQuery, decide })
	if (!params.refusal) return applyOrFail({ target, update, report: made, decisions })
	const refused = await target
		.transaction(async function applyTheUpdate(tx) {
			await tx.lifecycle.apply({ ...update, report: made, resolution: { decisions } })
		})
		.then(
			() => undefined,
			(error: unknown) => toDialecteError(error)?.key,
		)
	expect(refused).toBe(params.refusal)
}

/** The decisions asked: every group accepted or skipped, none, or the connections' addresses alone accepted. */
async function decisionsOf(params: {
	report: DiffReport
	sourceQuery: Core.Query<Config>
	decide: 'accept' | 'skip' | 'none' | 'connection-addresses'
}): Promise<DecisionMap> {
	const { report: made, sourceQuery, decide } = params
	if (decide === 'none') return new Map()
	if (decide === 'connection-addresses')
		return acceptingConnectionAddresses({ report: made, sourceQuery })
	return everyGroup({ report: made, decision: decide })
}

/** The apply of the report under the decisions given, failing the case when refused. */
export async function applyOrFail(params: {
	target: NonNullable<SclTest.ActParams<SclTest.BaseXmlTestCase>['target']>
	update: Awaited<ReturnType<typeof iidUpdateOfP1>>
	report: DiffReport
	decisions: DecisionMap
}): Promise<void> {
	const { target, update, report, decisions } = params
	await target
		.transaction(async function applyTheUpdate(tx) {
			await tx.lifecycle.apply({ ...update, report, resolution: { decisions } })
		})
		.catch(function refused(error: unknown): never {
			return expect.fail(`the apply was refused: ${String(error)}`)
		})
}

/**
 * The group changing an address value the project holds, as `groupSummaries` gives it: suggested skip, the system
 * tool's.
 */
export function valueChanged(params: {
	type: string
	on: string
	connection: string
	before: string
	after: string
}): Record<string, unknown> {
	const { type, on, connection, before, after } = params
	return {
		line: 'modified P',
		type,
		on,
		connection,
		text: { before, after },
		suggested: 'skip',
		owners: ['system-tool'],
		flags: ['communication'],
	}
}

/** The group changing the IP of P1's connection of AP1 from 10.0.0.1 to 10.0.0.9. */
export function ipOfAp1(): Record<string, unknown> {
	return valueChanged({
		type: 'IP',
		on: 'ConnectedAP AP1',
		connection: 'p1-ap1-on-w1',
		before: '10.0.0.1',
		after: '10.0.0.9',
	})
}

/** The group changing the IP of P1's connection of AP2 from 10.0.0.2 to 10.0.0.8. */
export function ipOfAp2(): Record<string, unknown> {
	return valueChanged({
		type: 'IP',
		on: 'ConnectedAP AP2',
		connection: 'p1-ap2-on-w1',
		before: '10.0.0.2',
		after: '10.0.0.8',
	})
}

/** The group changing the MAC address of the GSE of GCB1 from 01-0C-CD-01-00-01 to 01-0C-CD-01-00-02. */
export function macOfGcb1(): Record<string, unknown> {
	return valueChanged({
		type: 'MAC-Address',
		on: 'GSE GCB1',
		connection: 'p1-ap1-on-w1',
		before: '01-0C-CD-01-00-01',
		after: '01-0C-CD-01-00-02',
	})
}

/** The group changing the APPID of the SMV of MSVCB1 from 4001 to 4002. */
export function appidOfMsvcb1(): Record<string, unknown> {
	return valueChanged({
		type: 'APPID',
		on: 'SMV MSVCB1',
		connection: 'p1-ap1-on-w1',
		before: '4001',
		after: '4002',
	})
}

/** The group adding the IP gateway 10.0.0.254 to P1's connection of AP1. */
export function gatewayOfAp1(): Record<string, unknown> {
	return {
		line: 'added P',
		type: 'IP-GATEWAY',
		on: 'ConnectedAP AP1',
		suggested: 'accept',
		owners: ['system-tool'],
		flags: ['communication'],
	}
}

/** The warning that P1's connection of AP1 stays on W1, the IID putting it on another subnetwork. */
export function subNetworkKept(params: { sourceSubNetwork: string }): Record<string, unknown> {
	return {
		code: 'connection-subnetwork-kept',
		connection: { tagName: 'ConnectedAP', id: 'p1-ap1-on-w1' },
		subNetwork: { tagName: 'SubNetwork', id: 'w1' },
		source: 'ConnectedAP AP1',
		sourceSubNetwork: params.sourceSubNetwork,
	}
}

/** The IID as a file without uuids would give it: every element uuid and every uuid naming an element left out. */
export function withoutUuids(xml: string): string {
	return xml.replaceAll(/ (uuid|lnUuid|apUuid|cbUuid|srcCBUuid)="[^"]*"/g, '')
}

/**
 * The `type` of an address value and what holds its address: `ConnectedAP <access point>`, `GSE <control block>` or
 * `SMV <control block>`.
 */
async function holderOf(params: {
	query: Core.Query<Config>
	ref: Core.AnyRefOrRecord
}): Promise<{ type: string | undefined; holder: string } | undefined> {
	const value = await params.query.any.getRecord(params.ref)
	const address = value?.parent ? await params.query.any.getRecord(value.parent) : undefined
	const holder = address?.parent ? await params.query.any.getRecord(address.parent) : undefined
	if (value?.tagName !== 'P' || !holder) return undefined
	const name = readAttribute({
		record: holder,
		name: holder.tagName === 'ConnectedAP' ? 'apName' : 'cbName',
	})
	return {
		type: readAttribute({ record: value, name: 'type' }),
		holder: `${holder.tagName} ${name}`,
	}
}

/** The record id of the project's connection an element sits in, its own when it is one. */
async function connectionOf(params: {
	query: Core.Query<Config>
	ref: Core.AnyRefOrRecord
}): Promise<string | undefined> {
	let element = await params.query.any.getRecord(params.ref)
	while (element && element.tagName !== 'ConnectedAP')
		element = element.parent ? await params.query.any.getRecord(element.parent) : undefined
	return element?.id
}
