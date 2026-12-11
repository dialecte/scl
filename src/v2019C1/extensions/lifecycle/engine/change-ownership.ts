import {
	COMMUNICATION_TAGS,
	CONFIGURABLE_SETTING_VALUES,
	CONF_DATA_SET_TAG,
	CONF_LNS_TAG,
	CONTROL_BLOCK_SETTINGS,
	DATA_INSTANCE_CHILD_TAGS,
	DATA_INSTANCE_ADDRESS_ATTRIBUTE,
	DATA_SET_SETTING,
	EVERY_ATTRIBUTE,
	FIXED_LN_NAMING,
	NAME_PLATE_REVISIONS,
	NO_CAPABILITIES,
	REGISTRATION_TAGS,
	SUP_SUBSCRIPTION_TAG,
	SUPERVISION_LN_CLASSES,
} from './change-ownership.constants'
import { SUPERVISION_MAXIMUM_ATTRIBUTE } from './supervision-admission.constants'

import { VALUE_TAGS } from '@/v2019C1/extensions/data-model/query/read-value-types.constants'
import {
	SUPERVISION_KINDS,
	SUPERVISION_REFERENCE_ATTRIBUTE,
} from '@/v2019C1/extensions/dataflow/constants/supervision.constants'
import { readAttribute, readAttributes } from '@/v2019C1/helpers'

import type {
	ChangeOwner,
	ClassifiedPart,
	ClassifyAttributeParams,
	ClassifyElementParams,
	ClassifyTextParams,
	ConfDataSet,
	IedCapabilities,
	LogicalNodeNaming,
	NodeInAccessPointParams,
	OwnershipClass,
	OwnershipPolicy,
	PolicyParts,
	ReadOwnershipPolicyParams,
	SettableOnlyParams,
	SupSubscription,
} from './change-ownership.types'
import type { RemovalBase } from './removal-base.types'
import type { SupervisionPolicy } from '@/v2019C1/extensions/lifecycle/contract.types'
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
	function servicesOf(tagName: string): [string, AnyTreeRecord][] {
		return services.flatMap(([level, element]) =>
			element.tree
				.filter((service) => service.tagName === tagName)
				.map((service): [string, AnyTreeRecord] => [level, service]),
		)
	}
	return {
		confDataSet: new Map(
			servicesOf(CONF_DATA_SET_TAG).map(([level, element]): [string, ConfDataSet] => {
				const maxAttributes = Number(readAttribute({ record: element, name: 'maxAttributes' }))
				return [
					level,
					{
						modify: readAttribute({ record: element, name: 'modify' }) !== 'false',
						...(maxAttributes > 0 ? { maxAttributes } : {}),
					},
				]
			}),
		),
		supSubscription: new Map(
			servicesOf(SUP_SUBSCRIPTION_TAG).map(([level, element]): [string, SupSubscription] => [
				level,
				{
					maxGo: Number(readAttribute({ record: element, name: 'maxGo' })) || 0,
					maxSv: Number(readAttribute({ record: element, name: 'maxSv' })) || 0,
				},
			]),
		),
		// the services of the IED itself: an access point's own list does not give the IED the right to name its devices
		namesLogicalDevices: services.some(
			([level, element]) =>
				level === '' && element.tree.some((service) => service.tagName === 'ConfLdName'),
		),
		configurableSettings: new Map(
			services.map(([level, element]) => [level, configurableOf({ services: element })]),
		),
		fixedLnNames: new Map(
			servicesOf(CONF_LNS_TAG).map(([level, element]): [string, ReadonlySet<LogicalNodeNaming>] => [
				level,
				new Set(
					[...FIXED_LN_NAMING].flatMap(([attribute, naming]) =>
						readAttribute({ record: element, name: attribute, defaults: 'none' }) === 'true'
							? [naming]
							: [],
					),
				),
			]),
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
		fixedDataSets: new Set(fixedDataSetsOf({ node: sourceTree, accessPoint: '', capabilities })),
		entryLimits: new Map(entryLimitsOf({ node: sourceTree, accessPoint: '', capabilities })),
		supervisionValues: new Set(params.keepsSupervision ? supervisionValuesOf(sourceTree) : []),
		keepsSupervision: params.keepsSupervision === true,
		sharedElements: new Set(parts.sharedElements),
		fixedLnNames: new Map(parts.fixedLnNames),
	}
}

/**
 * The ids of the data sets under a node whose structure the device fixes: a block naming it whose settings do not let the
 * system tool configure `datSet` (a missing settings element is fixed), `ConfDataSet` forbidding `modify`, or more
 * entries than `maxAttributes`. A data set no block names follows `ConfDataSet` alone.
 */
function fixedDataSetsOf(params: {
	node: AnyTreeRecord
	accessPoint: string
	capabilities: IedCapabilities
}): string[] {
	const { node, capabilities } = params
	const accessPoint =
		node.tagName === 'AccessPoint'
			? readAttribute({ record: node, name: 'name' })
			: params.accessPoint
	const confDataSet = capabilities.confDataSet.get(accessPoint) ?? capabilities.confDataSet.get('')
	const own = node.tree
		.filter((child) => child.tagName === 'DataSet')
		.filter((dataSet) => {
			const name = readAttribute({ record: dataSet, name: 'name' })
			const entries = dataSet.tree.filter((child) => child.tagName === 'FCDA').length
			if (confDataSet?.modify === false) return true
			if (confDataSet?.maxAttributes !== undefined && entries > confDataSet.maxAttributes)
				return true
			return node.tree.some((block) => {
				const settings = CONTROL_BLOCK_SETTINGS.get(block.tagName)
				if (!settings || readAttribute({ record: block, name: 'datSet' }) !== name) return false
				const configurable =
					capabilities.configurableSettings.get(accessPoint)?.get(settings.settingsTag) ??
					capabilities.configurableSettings.get('')?.get(settings.settingsTag)
				return !configurable?.has(DATA_SET_SETTING)
			})
		})
		.map((dataSet) => dataSet.id)
	return [
		...own,
		...node.tree.flatMap((child) => fixedDataSetsOf({ node: child, accessPoint, capabilities })),
	]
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
		sharedElements: sharedPresenceOf({ node, accessPoint, capabilities }) ? [node.id] : [],
		fixedLnNames: fixedLnNamesOf({ node, accessPoint, capabilities }),
	}
	const below = node.tree.map((child) => policyPartsOf({ node: child, accessPoint, capabilities }))
	return {
		configurable: [...own.configurable, ...below.flatMap((part) => part.configurable)],
		revisionValues: [...own.revisionValues, ...below.flatMap((part) => part.revisionValues)],
		sharedElements: [...own.sharedElements, ...below.flatMap((part) => part.sharedElements)],
		fixedLnNames: [...own.fixedLnNames, ...below.flatMap((part) => part.fixedLnNames)],
	}
}

/**
 * Whether the system tool may add or remove an element of the device file: a control block whose Services settings
 * (those of its kind, see `CONTROL_BLOCK_SETTINGS`) exist and are all configurable, an absent one being fixed; a
 * supervision logical node its access point's `SupSubscription` admits (the access point's, else the IED's).
 */
function sharedPresenceOf(params: NodeInAccessPointParams): boolean {
	const { node, accessPoint, capabilities } = params
	const blockSettings = CONTROL_BLOCK_SETTINGS.get(node.tagName)
	if (blockSettings) {
		const configurable =
			capabilities.configurableSettings.get(accessPoint)?.get(blockSettings.settingsTag) ??
			capabilities.configurableSettings.get('')?.get(blockSettings.settingsTag)
		if (!configurable) return false
		return [...blockSettings.attributes.keys(), ...blockSettings.children.keys()].every((setting) =>
			configurable.has(setting),
		)
	}
	if (!isSupervisionLn(node)) return false
	const admitted =
		capabilities.supSubscription.get(accessPoint) ?? capabilities.supSubscription.get('')
	const lnClass = readAttribute({ record: node, name: 'lnClass', defaults: 'none' })
	const maximum =
		SUPERVISION_MAXIMUM_ATTRIBUTE[lnClass as keyof typeof SUPERVISION_MAXIMUM_ATTRIBUTE]
	return admitted !== undefined && admitted[maximum] > 0
}

/** What `ConfLNs` fixes of a logical node's naming, by record id (the access point's, else the IED's). */
function fixedLnNamesOf(
	params: NodeInAccessPointParams,
): [string, ReadonlySet<LogicalNodeNaming>][] {
	const { node, accessPoint, capabilities } = params
	if (node.tagName !== 'LN') return []
	const fixed = capabilities.fixedLnNames.get(accessPoint) ?? capabilities.fixedLnNames.get('')
	return fixed && fixed.size > 0 ? [[node.id, fixed]] : []
}

/** A control block, and the children holding the attributes of a setting, with what their Services let be configured. */
function markedBlock(params: NodeInAccessPointParams): [string, ReadonlySet<string>][] {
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

/**
 * The class of an element: the system tool's own by its tag and place; a device file's element by what it holds, given
 * its record and the policy. The device's unless its Services let the system tool change its presence: a control block
 * whose settings are configurable, an entry or a data set the device does not fix, a supervision logical node the access
 * point admits, a data instance holding settable values only. An input with no internal address is the system tool's.
 */
export function classifyElement(params: ClassifyElementParams): ClassifiedPart {
	const { tagName, section, record, parent, policy } = params
	if (section === 'communication' || COMMUNICATION_TAGS.has(tagName))
		return { ownership: 'system-owned', restriction: 'communication' }
	if (section === 'process') return { ownership: 'system-owned' }
	if (REGISTRATION_TAGS.has(tagName)) return { ownership: 'system-owned', restriction: 'data-flow' }
	if (tagName === 'LNode') return { ownership: 'system-owned' }
	if (!record || !policy) return { ownership: 'device-owned' }
	if (tagName === 'ExtRef' && !readAttribute({ record, name: 'intAddr', defaults: 'none' }))
		return { ownership: 'system-owned', restriction: 'data-flow' }
	if (policy.sharedElements.has(record.id)) return { ownership: 'shared' }
	if (tagName === 'DataSet')
		return { ownership: policy.fixedDataSets.has(record.id) ? 'device-owned' : 'shared' }
	if (tagName === 'FCDA' && parent?.tagName === 'DataSet')
		return { ownership: policy.fixedDataSets.has(parent.id) ? 'device-owned' : 'shared' }
	if (isDataInstance(record))
		return {
			ownership: holdsSettableValuesOnly({ record, settableValues: params.settableValues })
				? 'shared'
				: 'device-owned',
		}
	return { ownership: 'device-owned' }
}

/** Whether a node is a data object, a sub-instance or a data attribute instance. */
export function isDataInstance(record: AnyTreeRecord): boolean {
	return (
		record.tagName === VALUE_TAGS.object ||
		record.tagName === VALUE_TAGS.subInstance ||
		record.tagName === VALUE_TAGS.attribute
	)
}

/**
 * Whether a data instance holds values the project may set and nothing else: at least one `Val`, every `Val` settable,
 * no attribute of the device's (a `sAddr`) and no child that is no data instance or value. Deleting it then only resets
 * the values to the type's.
 */
function holdsSettableValuesOnly(params: SettableOnlyParams): boolean {
	const { record, settableValues } = params
	if (!settableValues) return false
	const values: AnyTreeRecord[] = []
	function walk(node: AnyTreeRecord): boolean {
		const foreignAttribute = Object.keys(readAttributes({ record: node, defaults: 'none' })).some(
			(name) => name === DATA_INSTANCE_ADDRESS_ATTRIBUTE,
		)
		if (foreignAttribute) return false
		for (const child of node.tree) {
			if (!DATA_INSTANCE_CHILD_TAGS.has(child.tagName)) return false
			if (child.tagName === VALUE_TAGS.value) values.push(child)
			else if (!walk(child)) return false
		}
		return true
	}
	return walk(record) && values.length > 0 && values.every((value) => settableValues.has(value.id))
}

/**
 * The class of an attribute of the device file's element: shared when its Services let the system tool configure it, or
 * when it names a logical node the device's `ConfLNs` does not fix (`prefix`, `inst`), or describes any element (`desc`).
 */
export function classifyAttribute(params: ClassifyAttributeParams): ClassifiedPart {
	const { policy, recordId, name, tagName } = params
	const configurable = policy.configurable.get(recordId)
	if (configurable?.has(name) || configurable?.has(EVERY_ATTRIBUTE))
		return { ownership: 'shared', reason: 'system-setting' }
	if (name === 'desc') return { ownership: 'shared' }
	if (tagName === 'LN' && (name === 'prefix' || name === 'inst'))
		return policy.fixedLnNames.get(recordId)?.has(name)
			? { ownership: 'device-owned' }
			: { ownership: 'shared' }
	return { ownership: 'device-owned' }
}

/**
 * The class of a value of the device file: a name plate revision is the system tool's, and only rises; a supervision
 * reference the project keeps and a value the project may set are shared; any other is the device's.
 */
export function classifyText(params: ClassifyTextParams): ClassifiedPart {
	if (params.policy.supervisionValues.has(params.valId))
		return { ownership: 'shared', reason: 'supervision' }
	if (params.policy.revisionValues.has(params.valId))
		return { ownership: 'system-owned', reason: 'revision-only-rises' }
	return params.settableValues?.has(params.valId)
		? { ownership: 'shared', reason: 'settable-value' }
		: { ownership: 'device-owned' }
}

/** Whether a node is an entry of the data set. */
export function entryOfDataSet(params: { child: AnyTreeRecord; dataSet: AnyTreeRecord }): boolean {
	return params.child.tagName === 'FCDA' && params.dataSet.tagName === 'DataSet'
}

/** The `maxAttributes` of the data sets under a node, by record id (the access point's `ConfDataSet`, else the IED's). */
function entryLimitsOf(params: {
	node: AnyTreeRecord
	accessPoint: string
	capabilities: IedCapabilities
}): [string, number][] {
	const { node, capabilities } = params
	const accessPoint =
		node.tagName === 'AccessPoint'
			? readAttribute({ record: node, name: 'name' })
			: params.accessPoint
	const limit = (capabilities.confDataSet.get(accessPoint) ?? capabilities.confDataSet.get(''))
		?.maxAttributes
	const own = limit === undefined ? [] : node.tree.filter((child) => child.tagName === 'DataSet')
	return [
		...own.map((dataSet): [string, number] => [dataSet.id, limit as number]),
		...node.tree.flatMap((child) => entryLimitsOf({ node: child, accessPoint, capabilities })),
	]
}

/**
 * What the device says of an entry of the project's the newer version drops, none for the project to keep: the data set
 * is fixed (the newer version's entries are the data set), or keeping the entries of the project's would pass the most
 * a data set may hold (`unmatchedEntries` counts them).
 */
export function readEntryRule(params: {
	policy: OwnershipPolicy
	dataSet: AnyTreeRecord
	unmatchedEntries: number
}): 'data-set-fixed' | 'data-set-over-max' | undefined {
	const { policy, dataSet, unmatchedEntries } = params
	if (policy.fixedDataSets.has(dataSet.id)) return 'data-set-fixed'
	const limit = policy.entryLimits.get(dataSet.id)
	const written = dataSet.tree.filter((child) => child.tagName === 'FCDA').length + unmatchedEntries
	return limit !== undefined && written > limit ? 'data-set-over-max' : undefined
}

/** Whether a logical node supervises a subscription: an `LN` of class LGOS or LSVS. */
export function isSupervisionLn(record: AnyTreeRecord): boolean {
	return (
		record.tagName === 'LN' &&
		SUPERVISION_LN_CLASSES.has(readAttribute({ record, name: 'lnClass', defaults: 'none' }))
	)
}

/**
 * The ids of the `Val` of the subscription references of a tree: the `setSrcRef` of the `GoCBRef` or `SvCBRef` data
 * object of each supervision logical node, not the other values such a logical node holds.
 */
function supervisionValuesOf(node: AnyTreeRecord): string[] {
	const own = isSupervisionLn(node)
		? node.tree
				.filter(
					(doi) =>
						doi.tagName === 'DOI' &&
						SUPERVISION_KINDS.some(
							(kind) => kind.dataObject === readAttribute({ record: doi, name: 'name' }),
						),
				)
				.flatMap((doi) => doi.tree)
				.filter(
					(dai) =>
						dai.tagName === 'DAI' &&
						readAttribute({ record: dai, name: 'name' }) === SUPERVISION_REFERENCE_ATTRIBUTE,
				)
				.flatMap((dai) =>
					dai.tree.filter((value) => value.tagName === 'Val').map((value) => value.id),
				)
		: []
	return [...own, ...node.tree.flatMap(supervisionValuesOf)]
}

/** Whether an update keeps the project's supervision as its own: asked to, and given no version of the IED. */
export function keepsSupervision(params: {
	supervision: SupervisionPolicy | undefined
	removalBase: RemovalBase
}): boolean {
	return params.supervision === 'keep-project' && params.removalBase.kind !== 'template-base'
}

/**
 * How many entries of the project's data set stay though the newer version drops them: the ones no version tells it
 * dropped (given the version the IED was placed from, its pairing tells which it held and the newer version dropped).
 */
export function countKeptEntries(params: {
	dataSet: AnyTreeRecord
	matchedInstanceIds: ReadonlySet<string>
	removalBase: RemovalBase
}): number {
	const { dataSet, matchedInstanceIds, removalBase } = params
	const pairing = removalBase.kind === 'template-base' ? removalBase.pairing : undefined
	return dataSet.tree.filter(
		(child) =>
			child.tagName === 'FCDA' &&
			!matchedInstanceIds.has(child.id) &&
			!pairing?.removedByTheirs.has(child.id),
	).length
}
