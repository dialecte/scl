import { VALUE_TAGS } from '@/v2019C1/extensions/data-model/query/read-value-types.constants'
import { CONF_REV_CONTROL_TAG_NAMES } from '@/v2019C1/extensions/lifecycle/layers/ied/bump-data-set-conf-revs.constants'

import type { ControlBlockSettings, IedCapabilities } from './change-ownership.types'

/** The tools a part of an IED can belong to, in the order a union lists them. */
export const CHANGE_OWNERS = ['ied-tool', 'system-tool'] as const

/** What the IED's own tool may not change, in the order a union lists them. */
export const IED_TOOL_RESTRICTIONS = [
	'data-flow',
	'communication',
	'name',
	'referenced-data',
	'used-by-another-ied',
] as const

/** What sits in the Communication section: its addresses are the system tool's. */
export const COMMUNICATION_TAGS: ReadonlySet<string> = new Set([
	'Communication',
	'SubNetwork',
	'BitRate',
	'ConnectedAP',
	'Address',
	'P',
	'GSE',
	'SMV',
	'PhysConn',
])

/** The elements allocating the clients of a control block: the system tool's data flow. */
export const REGISTRATION_TAGS: ReadonlySet<string> = new Set(['ClientLN', 'IEDName'])

/** The control blocks, the ones that carry a data set's name and the log control. */
export const CONTROL_BLOCK_TAGS: ReadonlySet<string> = new Set([
	...CONF_REV_CONTROL_TAG_NAMES,
	'LogControl',
])

/** The data set and its entries. */
export const DATA_SET_TAGS: ReadonlySet<string> = new Set(['DataSet', 'FCDA'])

/**
 * What a device file's Services settings say of each control block: the settings element, the block attribute each
 * setting stands for, and the child element whose attributes it stands for (`optFields`, `trgOps`).
 */
export const CONTROL_BLOCK_SETTINGS: ReadonlyMap<string, ControlBlockSettings> = new Map([
	[
		'ReportControl',
		{
			settingsTag: 'ReportSettings',
			attributes: new Map([
				['cbName', 'name'],
				['datSet', 'datSet'],
				['rptID', 'rptID'],
				['bufTime', 'bufTime'],
				['intgPd', 'intgPd'],
			]),
			children: new Map([
				['optFields', 'OptFields'],
				['trgOps', 'TrgOps'],
			]),
		},
	],
	[
		'LogControl',
		{
			settingsTag: 'LogSettings',
			attributes: new Map([
				['cbName', 'name'],
				['datSet', 'datSet'],
				['intgPd', 'intgPd'],
				['logEna', 'logEna'],
			]),
			children: new Map([['trgOps', 'TrgOps']]),
		},
	],
	[
		'GSEControl',
		{
			settingsTag: 'GSESettings',
			attributes: new Map([
				['cbName', 'name'],
				['datSet', 'datSet'],
				['appID', 'appID'],
			]),
			children: new Map(),
		},
	],
	[
		'SampledValueControl',
		{
			settingsTag: 'SMVSettings',
			attributes: new Map([
				['cbName', 'name'],
				['datSet', 'datSet'],
				['svID', 'smvID'],
				['smpRate', 'smpRate'],
				['nofASDU', 'nofASDU'],
			]),
			children: new Map([['optFields', 'SmvOpts']]),
		},
	],
])

/** What a setting says when the system tool may configure it: `Conf`, or `Dyn` (also at run time). */
export const CONFIGURABLE_SETTING_VALUES: ReadonlySet<string> = new Set(['Conf', 'Dyn'])

/**
 * The name plate revision counting the values of a functional constraint: setting values (`SE`, `SP`, and the setting
 * groups `SG`) count in `paramRev`, configuration values (`CF`) in `valRev`.
 */
export const REVISION_OF_CONSTRAINT: ReadonlyMap<string, string> = new Map([
	['SE', 'paramRev'],
	['SP', 'paramRev'],
	['SG', 'paramRev'],
	['CF', 'valRev'],
])

/** The name plate data attributes counting what changed: they only rise. */
export const NAME_PLATE_REVISIONS: ReadonlySet<string> = new Set(REVISION_OF_CONSTRAINT.values())

/** Every attribute of an element, in a policy's `configurable`. */
export const EVERY_ATTRIBUTE = '*'

/** Nothing the system tool may configure: what a fork, or a file without Services, holds. */
export const NO_CAPABILITIES: IedCapabilities = {
	configurableSettings: new Map(),
	namesLogicalDevices: false,
	confDataSet: new Map(),
	supSubscription: new Map(),
	fixedLnNames: new Map(),
}

/** The logical node classes supervising a subscription: GOOSE (`LGOS`) and sampled values (`LSVS`). */
export const SUPERVISION_LN_CLASSES: ReadonlySet<string> = new Set(['LGOS', 'LSVS'])

/** The setting of a control block that fixes the structure of the data set it names (`datSet`). */
export const DATA_SET_SETTING = 'datSet'

/** The Services element telling how a data set may be configured (`modify`, `maxAttributes`). */
export const CONF_DATA_SET_TAG = 'ConfDataSet'

/** The Services element telling how many GOOSE and sampled value subscriptions the system tool may configure. */
export const SUP_SUBSCRIPTION_TAG = 'SupSubscription'

/** The Services element telling whether the system tool may rename the logical nodes (`fixPrefix`, `fixLnInst`). */
export const CONF_LNS_TAG = 'ConfLNs'

/** What `ConfLNs` fixes of a logical node's naming, by the attribute of the Services element and the logical node's. */
export const FIXED_LN_NAMING: ReadonlyMap<string, 'prefix' | 'inst'> = new Map([
	['fixPrefix', 'prefix'],
	['fixLnInst', 'inst'],
])

/**
 * The attribute of a data instance that addresses it on the device's side (the standard's `sAddr`): a data instance
 * holding it is the device's. The others the definition declares (`valKind`, `valImport`, `ix`) qualify its value.
 */
export const DATA_INSTANCE_ADDRESS_ATTRIBUTE = 'sAddr'

/** The children of a data instance that are data instances or values: any other child is the device's. */
export const DATA_INSTANCE_CHILD_TAGS: ReadonlySet<string> = new Set(Object.values(VALUE_TAGS))
