import { readScopeBoundIeds } from './carried-ied-placement'
import { checkFrozenIed } from './frozen-ied'

import { toRef } from '@dialecte/core/helpers'

import { boundIeds } from '@/v2019C1/extensions/lifecycle/ied/bound-ieds'
import { readAttribute } from '@/v2019C1/helpers'

import type {
	ReadFrameCopiesParams,
	ReadSsdIedInstancesParams,
	SsdIedCopy,
	SsdIedInstances,
	TemplateIed,
	CopyKind,
	ImplementedLineages,
} from './ssd-ied-instances.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { BoundIed } from '@/v2019C1/extensions/lifecycle/ied/bound-ieds.types'
import type * as Core from '@dialecte/core'
import type { AnyRefOrRecord, AnyTrackedRecord } from '@dialecte/core'

/**
 * The IED copies of the instances of a substation template an update of it reads, and what it does with each: the copy
 * of each IED the template's LNodes are bound to is the one the project's instance of the frame is tied to (it implements
 * or specifies an LNode of the instance) and that carries the template IED's uuid as its lineage, never found by name.
 *
 * A copy of an S-IED is `updated`, unless a real IED now implements what it specifies (`left`: it is the specification
 * the real IED replaced) or its engineering right freezes it (`frozen`). The copy of an IED that is a real one in the
 * template is `left`. An IED the template is bound to that the instance holds no copy of, or several, is `notInInstance`
 * with the real IEDs implementing what the template ties to it: it is never added again. A copy tied to several
 * instances is read for the first.
 *
 * Why not `checkIedInstance`: it resolves ONE IED by name for the IED verb's scenario (refusal R1: `resolveIedScenario`);
 * here the instances come from the frames' LNode ties and the lineage of the template's IEDs, all read once for every
 * frame, which one-IED-at-a-time resolution cannot share.
 */
export async function readSsdIedInstances(
	query: Core.Query<Config>,
	params: ReadSsdIedInstancesParams,
): Promise<SsdIedInstances> {
	const { sourceQuery, scopeRef, leftOut, frames, matchKey } = params
	const result: SsdIedInstances = { updated: [], left: [], frozen: [], notInInstance: [] }
	if (frames.length === 0) return result
	const templateIeds = await readTemplateIeds(sourceQuery, { scopeRef, leftOut })
	if (templateIeds.length === 0) return result

	const projectIeds = await query.getRecordsByTagName('IED')
	const copiesByLineage = Map.groupBy(
		projectIeds.filter((record) => lineageOf({ record, matchKey }) !== undefined),
		(record) => lineageOf({ record, matchKey }) as string,
	)
	const seen = new Set<string>()
	for (const frame of frames) {
		const read = await readFrameCopies(query, { frame, templateIeds, copiesByLineage })
		for (const copy of read.copies) {
			if (seen.has(copy.instance.id)) continue
			seen.add(copy.instance.id)
			const kept = classifyCopy(copy)
			if (kept.kind === 'updated') result.updated.push(copy)
			else if (kept.kind === 'frozen') result.frozen.push(copy)
			else result.left.push({ ...copy, reason: kept.reason })
		}
		result.notInInstance.push(...read.notInInstance)
	}
	return result
}

/** The template's IEDs bound to the scope, each with its uuid and the uuids of the LNodes it is tied to. */
async function readTemplateIeds(
	query: Core.Query<Config>,
	params: Pick<ReadSsdIedInstancesParams, 'scopeRef' | 'leftOut'>,
): Promise<TemplateIed[]> {
	const bound = await readScopeBoundIeds(query, params)
	const lnodes = bound.flatMap((entry) => [...entry.inside.implements, ...entry.inside.specifies])
	const records = await query.any.getRecords(lnodes)
	const uuidOfLNode = new Map(
		records.flatMap((record) => {
			const uuid = record ? readAttribute({ record, name: 'uuid', defaults: 'none' }) : undefined
			return record && uuid ? [[record.id, uuid] as const] : []
		}),
	)
	const iedRecords = await query.any.getRecords(bound.map((entry) => entry.ied))
	return bound.flatMap(function templateIedOf(entry, position): TemplateIed[] {
		const record = iedRecords[position]
		const uuid = record ? readAttribute({ record, name: 'uuid', defaults: 'none' }) : undefined
		if (!uuid) return []
		const lnodeUuids = [...entry.inside.implements, ...entry.inside.specifies].flatMap((lnode) => {
			const lnodeUuid = uuidOfLNode.get(lnode.id)
			return lnodeUuid ? [lnodeUuid] : []
		})
		return [{ bound: entry, uuid, lnodeUuids: new Set(lnodeUuids) }]
	})
}

/** What one instance of the frame holds of the template's IEDs: the copies it is tied to, and those it lacks. */
async function readFrameCopies(
	query: Core.Query<Config>,
	params: ReadFrameCopiesParams,
): Promise<{ copies: SsdIedCopy[]; notInInstance: SsdIedInstances['notInInstance'] }> {
	const { frame, templateIeds, copiesByLineage } = params
	const { ieds: tied } = await boundIeds(query, {
		scopeRef: frame as Parameters<typeof boundIeds>[1]['scopeRef'],
	})
	const real = tied.filter((entry) => entry.kind === 'implemented')
	const realLineages = await readImplementedLineages(query, { real })
	const tiedIds = new Set(tied.map((entry) => entry.ied.id))
	const copies: SsdIedCopy[] = []
	const notInInstance: SsdIedInstances['notInInstance'] = []
	for (const template of templateIeds) {
		const held = (copiesByLineage.get(template.uuid) ?? []).filter((copy) => tiedIds.has(copy.id))
		const source = template.bound.ied
		if (held.length === 1) {
			const [instance] = held
			const copyTies = tied.find((entry) => entry.ied.id === instance.id)
			copies.push({
				source,
				instance,
				frame,
				template: template.bound.kind,
				implementedBy: implementersOf({ specified: copyTies, real }),
			})
			continue
		}
		notInInstance.push({
			code: 'ied-not-in-instance',
			source,
			instance: frame,
			implementedBy: held.length === 0 ? standingFor({ template, realLineages }) : [],
		})
	}
	return { copies, notInInstance }
}

/** The real IEDs implementing an LNode the S-IED copy is only specified on: those that replaced it. */
function implementersOf(params: {
	specified: BoundIed | undefined
	real: readonly BoundIed[]
}): Scl.Ref<'IED'>[] {
	const { specified, real } = params
	if (!specified || specified.inside.implements.length > 0) return []
	const specifiedIds = new Set(specified.inside.specifies.map((lnode) => lnode.id))
	return real
		.filter((entry) => entry.inside.implements.some((lnode) => specifiedIds.has(lnode.id)))
		.map((entry) => entry.ied)
}

/** The lineages of the LNodes each real IED of the instance implements, the LNodes read in one query. */
async function readImplementedLineages(
	query: Core.Query<Config>,
	params: { real: readonly BoundIed[] },
): Promise<ImplementedLineages[]> {
	const lnodes = params.real.flatMap((entry) => [...entry.inside.implements])
	const records = await query.any.getRecords(lnodes)
	const lineageById = new Map(
		records.flatMap((record) => {
			const lineage = record
				? readAttribute({ record, name: 'templateUuid', defaults: 'none' })
				: undefined
			return record && lineage ? [[record.id, lineage] as const] : []
		}),
	)
	return params.real.map((entry) => ({
		ied: entry.ied,
		lineages: new Set(
			entry.inside.implements.flatMap((lnode) => {
				const lineage = lineageById.get(lnode.id)
				return lineage ? [lineage] : []
			}),
		),
	}))
}

/** The real IEDs of the instance implementing an LNode that stands for one the template ties to its IED. */
function standingFor(params: {
	template: TemplateIed
	realLineages: readonly ImplementedLineages[]
}): AnyRefOrRecord[] {
	const { template } = params
	return params.realLineages
		.filter((entry) => [...entry.lineages].some((lineage) => template.lnodeUuids.has(lineage)))
		.map((entry) => entry.ied)
}

/** What the update does with a copy: write it, leave it for the real IED that replaced it, or leave it frozen. */
function classifyCopy(copy: SsdIedCopy): CopyKind {
	if (copy.template === 'implemented') return { kind: 'left', reason: 'real-ied' }
	if (copy.implementedBy.length > 0) return { kind: 'left', reason: 'replaced-by-real-ied' }
	const refused = checkFrozenIed({ instance: copy.instance, operation: 'update (ssd)' })
	return refused ? { kind: 'frozen' } : { kind: 'updated' }
}

/** The lineage an IED of the project carries under the scenario's key. */
function lineageOf(params: {
	record: AnyTrackedRecord
	matchKey: ReadSsdIedInstancesParams['matchKey']
}): string | undefined {
	return readAttribute({ record: params.record, name: params.matchKey, defaults: 'none' })
}

/** A copy's ref. */
export function copyRef(copy: SsdIedCopy): Scl.Ref<'IED'> {
	return toRef(copy.instance) as Scl.Ref<'IED'>
}
