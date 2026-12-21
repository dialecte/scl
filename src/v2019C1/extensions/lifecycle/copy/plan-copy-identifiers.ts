import { RENEWED_IDENTIFIERS } from './copy-ied.constants'
import { renewIdentifiers } from './renew-identifiers'

import { ownIedName } from '@/v2019C1/extensions/reference/query/ied-tuple/own-ied-name'
import { readAttribute } from '@/v2019C1/helpers'

import type { CopiedIdentifier, RenewedAttribute, RenewedElement } from './renew-identifiers.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { IedSection } from '@/v2019C1/extensions/dataflow/query/ied-section.types'
import type * as Core from '@dialecte/core'
import type { AnyRawRecord } from '@dialecte/core'

/** An identifier of the IED section: the element holding it, the IED it is of, its value. */
type HeldIdentifier = CopiedIdentifier & { ied: string; tagName: Scl.ElementsOf }

/**
 * The identifiers the copy of an IED renews (see `renewIdentifiers`). The copy's own are read from the IED section of the
 * document it is read from (already read: no read of its own); the values the project holds are read once per attribute
 * for the whole project, the original's included when the copy is made in its document, with the default names of the
 * logical devices of its IEDs, which an `ldName` may not equal.
 */
export async function planCopyIdentifiers(
	query: Core.Query<Config>,
	params: {
		sourceSection: IedSection
		destinationSection: IedSection
		iedId: string
		rename: { from: string; to: string }
		/** The values the copies of the same set renewed before this one: taken too, so no two copies end alike. */
		alsoTaken?: readonly RenewedElement[]
	},
): Promise<RenewedElement[]> {
	const { sourceSection, destinationSection, iedId, rename } = params
	const copied = identifiersOf({ section: sourceSection }).filter(({ ied }) => ied === iedId)
	const taken: Record<RenewedAttribute, ReadonlySet<string>> = await takenValues(query, {
		destinationSection,
	})
	for (const { attribute, renewed } of params.alsoTaken ?? [])
		taken[attribute] = new Set([...taken[attribute], renewed])
	const tagNameOf = new Map(copied.map(({ id, tagName }) => [id, tagName] as const))
	const deviceInstances = new Set(instancesOf({ section: sourceSection, iedId }))
	return renewIdentifiers({ identifiers: copied, rename, taken, deviceInstances }).map(
		(renewed) => ({
			...renewed,
			tagName: tagNameOf.get(renewed.id) ?? 'IED',
		}),
	)
}

/** Every value of the renewed attributes the project holds: one read per tag, and the default logical device names. */
async function takenValues(
	query: Core.Query<Config>,
	params: { destinationSection: IedSection },
): Promise<Record<RenewedAttribute, ReadonlySet<string>>> {
	const held = await Promise.all(
		RENEWED_IDENTIFIERS.map(async function takenOf({ tagName, attribute, ...rest }) {
			const values = await valuesOf({ query, tagName, attribute })
			if ('defaultNames' in rest) for (const name of defaultDeviceNames(params)) values.add(name)
			return [attribute as RenewedAttribute, values] as const
		}),
	)
	return Object.fromEntries(held) as Record<RenewedAttribute, Set<string>>
}

/** The values one attribute holds on every element of a tag. */
async function valuesOf(params: {
	query: Core.Query<Config>
	tagName: (typeof RENEWED_IDENTIFIERS)[number]['tagName']
	attribute: RenewedAttribute
}): Promise<Set<string>> {
	const { query, tagName, attribute } = params
	const records = await query.getRecordsByTagName(tagName)
	return new Set(
		records.flatMap((record) => {
			const value = readAttribute({ record, name: attribute, defaults: 'none' })
			return value ? [value] : []
		}),
	)
}

/** The name a logical device goes by when it sets no `ldName`: its IED's name and its `inst`, for every device of the section. */
function defaultDeviceNames(params: { destinationSection: IedSection }): string[] {
	const names = new Map<string, string>()
	for (const node of params.destinationSection.logicalNodes) {
		const device = node.ancestry.find((record) => record.id === node.ldevice?.id)
		if (!device || names.has(device.id)) continue
		const inst = readAttribute({ record: device, name: 'inst', defaults: 'none' }) ?? ''
		names.set(device.id, `${ownIedName({ ancestry: node.ancestry }) ?? ''}${inst}`)
	}
	return [...names.values()]
}

/** The `inst` of each logical device of an IED of a section. */
function instancesOf(params: { section: IedSection; iedId: string }): string[] {
	const { section, iedId } = params
	const devices = new Map<string, AnyRawRecord>()
	for (const node of section.logicalNodes) {
		if (node.ied.id !== iedId) continue
		const device = node.ancestry.find((record) => record.id === node.ldevice?.id)
		if (device) devices.set(device.id, device)
	}
	return [...devices.values()].flatMap((record) => {
		const inst = readAttribute({ record, name: 'inst', defaults: 'none' })
		return inst ? [inst] : []
	})
}

/** Every identifier of the renewed kinds a section holds, in document order. */
function identifiersOf(params: { section: IedSection }): HeldIdentifier[] {
	const { section } = params
	const attributeOf = new Map<string, string>(
		RENEWED_IDENTIFIERS.map(({ tagName, attribute }) => [tagName, attribute]),
	)
	const controlBlocks = [...section.controlBlocks.values()].flatMap(function ofControlBlock(node) {
		const attribute = attributeOf.get(node.record.tagName)
		return attribute ? identifierOf({ record: node.record, attribute, ied: node.ied.id }) : []
	})
	const devices = new Map<string, AnyRawRecord>()
	const deviceIed = new Map<string, string>()
	for (const node of section.logicalNodes) {
		const device = node.ancestry.find((record) => record.id === node.ldevice?.id)
		if (!device || devices.has(device.id)) continue
		devices.set(device.id, device)
		deviceIed.set(device.id, node.ied.id)
	}
	const logicalDevices = [...devices.values()].flatMap(function ofDevice(record) {
		const attribute = attributeOf.get(record.tagName)
		return attribute ? identifierOf({ record, attribute, ied: deviceIed.get(record.id) ?? '' }) : []
	})
	return [...controlBlocks, ...logicalDevices]
}

/** The identifier an element holds, none when it holds none (an empty value is no identifier). */
function identifierOf(params: {
	record: AnyRawRecord
	attribute: string
	ied: string
}): HeldIdentifier[] {
	const { record, attribute, ied } = params
	const value = readAttribute({ record, name: attribute, defaults: 'none' })
	return value
		? [
				{
					id: record.id,
					attribute: attribute as RenewedAttribute,
					value,
					ied,
					tagName: record.tagName as Scl.ElementsOf,
				},
			]
		: []
}
