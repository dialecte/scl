import {
	COMMUNICATION_TAGS,
	CONFIGURABLE_SETTING_VALUES,
	CONTROL_BLOCK_SETTINGS,
	EVERY_ATTRIBUTE,
	NAME_PLATE_REVISIONS,
	NO_CAPABILITIES,
	REGISTRATION_TAGS,
} from './change-ownership.constants'

import { readAttribute } from '@/v2019C1/helpers'

import type {
	ChangeOwner,
	ClassifiedPart,
	ClassifyAttributeParams,
	ClassifyElementParams,
	ClassifyTextParams,
	IedCapabilities,
	OwnershipClass,
	OwnershipPolicy,
	PolicyParts,
	ReadOwnershipPolicyParams,
} from './change-ownership.types'
import type { AnyTreeRecord } from '@dialecte/core'

/** The tools that own a part of each class: the system tool its own, the IED's tool the device's and the shared. */
export function ownersOfClass(ownership: OwnershipClass): readonly ChangeOwner[] {
	return ownership === 'system-owned' ? ['system-tool'] : ['ied-tool']
}

/**
 * What the device file's IED lets the system tool change: the settings its `Services` mark `Conf` or `Dyn`, at the IED
 * and at each access point, and whether it lets the system tool name the logical devices (`ConfLdName`). A setting
 * left out is fixed. Read from the tree as held.
 */
export function readIedCapabilities(params: { sourceTree: AnyTreeRecord }): IedCapabilities {
	const { sourceTree } = params
	if (sourceTree.tagName !== 'IED') return NO_CAPABILITIES
	const levels: [string, AnyTreeRecord][] = [
		['', sourceTree],
		...sourceTree.tree
			.filter((child) => child.tagName === 'AccessPoint')
			.map((ap): [string, AnyTreeRecord] => [readAttribute({ record: ap, name: 'name' }), ap]),
	]
	const services = levels.flatMap(([level, holder]) =>
		holder.tree
			.filter((child) => child.tagName === 'Services')
			.map((element): [string, AnyTreeRecord] => [level, element]),
	)
	return {
		// the services of the IED itself: an access point's own list does not give the IED the right to name its devices
		namesLogicalDevices: services.some(
			([level, element]) =>
				level === '' && element.tree.some((service) => service.tagName === 'ConfLdName'),
		),
		configurableSettings: new Map(
			services.map(([level, element]) => [level, configurableOf({ services: element })]),
		),
	}
}

/** The settings of one `Services`, per settings element: the names marked `Conf` or `Dyn`. */
function configurableOf(params: {
	services: AnyTreeRecord
}): ReadonlyMap<string, ReadonlySet<string>> {
	return new Map(
		params.services.tree
			.filter((settings) =>
				[...CONTROL_BLOCK_SETTINGS.values()].some((s) => s.settingsTag === settings.tagName),
			)
			.map((settings): [string, ReadonlySet<string>] => [
				settings.tagName,
				new Set(
					settings.attributes
						.filter((attribute) => CONFIGURABLE_SETTING_VALUES.has(String(attribute.value)))
						.map((attribute) => attribute.name),
				),
			]),
	)
}

/**
 * The device file's parts as they land on its elements for one walk: for each control block, and the child holding the
 * attributes of a setting, what the system tool may configure of it (the block's access point's Services, else the IED's),
 * and the name plate revision values.
 */
export function readOwnershipPolicy(params: ReadOwnershipPolicyParams): OwnershipPolicy {
	const { sourceTree, capabilities } = params
	const parts = policyPartsOf({ node: sourceTree, accessPoint: '', capabilities })
	return {
		capabilities,
		configurable: new Map(parts.configurable),
		revisionValues: new Set(parts.revisionValues),
	}
}

/** What the policy holds for a node and below it, each part read from the tree as held. */
function policyPartsOf(params: {
	node: AnyTreeRecord
	accessPoint: string
	capabilities: IedCapabilities
}): PolicyParts {
	const { node, capabilities } = params
	const accessPoint =
		node.tagName === 'AccessPoint'
			? readAttribute({ record: node, name: 'name' })
			: params.accessPoint
	const own: PolicyParts = {
		configurable: markedBlock({ node, accessPoint, capabilities }),
		revisionValues:
			node.tagName === 'DAI' &&
			NAME_PLATE_REVISIONS.has(readAttribute({ record: node, name: 'name' }))
				? node.tree.filter((child) => child.tagName === 'Val').map((value) => value.id)
				: [],
	}
	const below = node.tree.map((child) => policyPartsOf({ node: child, accessPoint, capabilities }))
	return {
		configurable: [...own.configurable, ...below.flatMap((part) => part.configurable)],
		revisionValues: [...own.revisionValues, ...below.flatMap((part) => part.revisionValues)],
	}
}

/** A control block, and the children holding the attributes of a setting, with what their Services let be configured. */
function markedBlock(params: {
	node: AnyTreeRecord
	accessPoint: string
	capabilities: IedCapabilities
}): [string, ReadonlySet<string>][] {
	const { node, accessPoint, capabilities } = params
	const blockSettings = CONTROL_BLOCK_SETTINGS.get(node.tagName)
	if (!blockSettings) return []
	const settings =
		capabilities.configurableSettings.get(accessPoint)?.get(blockSettings.settingsTag) ??
		capabilities.configurableSettings.get('')?.get(blockSettings.settingsTag)
	if (!settings || settings.size === 0) return []
	const attributes = [...blockSettings.attributes]
		.filter(([setting]) => settings.has(setting))
		.map(([, attribute]) => attribute)
	const block: [string, ReadonlySet<string>][] =
		attributes.length > 0 ? [[node.id, new Set(attributes)]] : []
	const children = [...blockSettings.children]
		.filter(([setting]) => settings.has(setting))
		.flatMap(([, childTag]) => node.tree.filter((element) => element.tagName === childTag))
		.map((child): [string, ReadonlySet<string>] => [child.id, new Set([EVERY_ATTRIBUTE])])
	return [...block, ...children]
}

/** The class of an element by its tag and place: the system tool's own, or the device's. */
export function classifyElement(params: ClassifyElementParams): ClassifiedPart {
	const { tagName, section } = params
	if (section === 'communication' || COMMUNICATION_TAGS.has(tagName))
		return { ownership: 'system-owned', restriction: 'communication' }
	if (section === 'process') return { ownership: 'system-owned' }
	if (REGISTRATION_TAGS.has(tagName)) return { ownership: 'system-owned', restriction: 'data-flow' }
	if (tagName === 'LNode') return { ownership: 'system-owned' }
	return { ownership: 'device-owned' }
}

/** The class of an attribute of the device file's element: shared when its Services let the system tool configure it. */
export function classifyAttribute(params: ClassifyAttributeParams): ClassifiedPart {
	const configurable = params.policy.configurable.get(params.recordId)
	return configurable?.has(params.name) || configurable?.has(EVERY_ATTRIBUTE)
		? { ownership: 'shared', reason: 'system-setting' }
		: { ownership: 'device-owned' }
}

/** The class of a value of the device file: a name plate revision is the system tool's, and only rises. */
export function classifyText(params: ClassifyTextParams): ClassifiedPart {
	return params.policy.revisionValues.has(params.valId)
		? { ownership: 'system-owned', reason: 'revision-only-rises' }
		: { ownership: 'device-owned' }
}
