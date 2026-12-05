import {
	DATA_SET_SERVICE_TAG,
	FIXED_SETTING,
	SETTINGS_TAG_BY_CONTROL_BLOCK,
} from '../constants/data-cleanup.constants'
import { isFixed } from './plan-subscription-bookkeeping'
import { BOOLEAN_TRUE_VALUES } from './plan-subscription-bookkeeping.constants'

import {
	DATAFLOW_ENGINEERING_RIGHT,
	ENGINEERING_RIGHT_ATTRIBUTE,
} from '@/v2019C1/constants/attribute-names.constants'
import { CONF_REV_CONTROL_TAGS } from '@/v2019C1/extensions/lifecycle/layers/ied/bump-data-set-conf-revs.constants'
import { readAttribute, readAttributes } from '@/v2019C1/helpers'
import {
	DATAFLOW_IED_REASON,
	FIXED_IED_REASON,
} from '@/v2019C1/hooks/shared/fixed-ied-writes.constants'

import type {
	CleanupCapabilities,
	DataCleanupCapability,
	DataCleanupCapabilityParams,
	ServiceEntry,
	ServiceHolder,
} from './data-cleanup-capability.types'
import type { ControlBlockNode, IedNode } from './ied-section.types'
import type { AnyRawRecord } from '@dialecte/core'

/** Whether an IED's capabilities and engineering right allow cleanup of a data set entry, data set or control block. */
export function dataCleanupCapability(params: DataCleanupCapabilityParams): DataCleanupCapability {
	const { node, unusedData } = params
	if (isFixed({ ancestry: node.ancestry })) return FIXED_IED_REASON
	if (isReceivedForDataflow({ ancestry: node.ancestry })) return DATAFLOW_IED_REASON
	if (isControlBlockNode(node)) return controlBlockCapability({ node, unusedData })
	const capability = dataSetCapability({ node, unusedData })
	if (capability !== 'modifiable' || node.ref.tagName === 'FCDA') return capability
	for (const sender of params.senders ?? []) {
		const senderCapability = dataSetReferenceCapability({ node: sender, unusedData })
		if (senderCapability !== 'modifiable') return senderCapability
	}
	return 'modifiable'
}

function isControlBlockNode(node: DataCleanupCapabilityParams['node']): node is ControlBlockNode {
	return CONF_REV_CONTROL_TAGS.has(node.ref.tagName)
}

/** Whether the IED has the dataflow right: its publisher data is kept. */
function isReceivedForDataflow(params: { ancestry: readonly AnyRawRecord[] }): boolean {
	const ied = params.ancestry.find((record) => record.tagName === 'IED')
	return (
		ied !== undefined &&
		readAttribute({ record: ied, name: ENGINEERING_RIGHT_ATTRIBUTE }) === DATAFLOW_ENGINEERING_RIGHT
	)
}

/**
 * Existing data sets may be modified when no ConfDataSet says otherwise; one holding more entries than its
 * `maxAttributes` may not.
 */
function dataSetCapability(params: {
	node: IedNode<'FCDA'> | IedNode<'DataSet'>
	unusedData: CleanupCapabilities
}): DataCleanupCapability {
	const service = serviceOf({
		node: params.node,
		services: params.unusedData.services,
		tagName: DATA_SET_SERVICE_TAG,
	})
	const dataSet =
		params.node.ref.tagName === 'DataSet' ? params.node.record : params.node.ancestry.at(-1)
	const entries = dataSet?.children.filter((child) => child.tagName === 'FCDA').length ?? 0
	return dataSetModifiability({ service: service?.record, entries })
}

/**
 * Whether a configured data set of the given number of entries may change under its `ConfDataSet` (`service`): always
 * without one; never when it says `modify` false, or when the data set holds more entries than its `maxAttributes`
 * (the system configurator leaves such a data set as it is).
 */
export function dataSetModifiability(params: {
	service: AnyRawRecord | undefined
	entries: number
}): 'modifiable' | 'not-modifiable' {
	const { service, entries } = params
	if (!service) return 'modifiable'
	const modify = readAttribute({ record: service, name: 'modify' })
	if (!BOOLEAN_TRUE_VALUES.has(modify)) return 'not-modifiable'
	const maxAttributes = readAttribute({ record: service, name: 'maxAttributes', defaults: 'none' })
	return maxAttributes !== '' && entries > Number(maxAttributes) ? 'not-modifiable' : 'modifiable'
}

/** A control block may be deleted only when no value of its Settings element, defaults included, is `Fix`. */
function controlBlockCapability(params: {
	node: ControlBlockNode
	unusedData: CleanupCapabilities
}): DataCleanupCapability {
	const service = serviceOf({
		node: params.node,
		services: params.unusedData.services,
		tagName: SETTINGS_TAG_BY_CONTROL_BLOCK[params.node.ref.tagName],
	})
	if (!service) return 'not-modifiable'
	const ignoreDataLabel =
		params.node.record.tagName === 'GSEControl' &&
		readAttribute({ record: params.node.record, name: 'type' }) !== 'GSSE'
	const fixed = Object.entries(readAttributes({ record: service.record })).some(
		([name, value]) => value === FIXED_SETTING && !(ignoreDataLabel && name === 'dataLabel'),
	)
	if (fixed) return 'fixed'

	if (params.node.record.tagName === 'ReportControl') {
		const report = serviceOf({
			node: params.node,
			services: params.unusedData.services,
			tagName: 'ConfReportControl',
		})
		if (report?.record.tagName === 'ConfReportControl') {
			const { bufMode, bufConf } = readAttributes({ record: report.record })
			const buffered = BOOLEAN_TRUE_VALUES.has(
				readAttribute({ record: params.node.record, name: 'buffered' }),
			)
			if (
				bufMode !== 'both' &&
				!BOOLEAN_TRUE_VALUES.has(bufConf) &&
				(bufMode === 'buffered') !== buffered
			)
				return 'not-modifiable'
		}
	}

	if (params.node.record.tagName === 'SampledValueControl') {
		const sampled = serviceOf({
			node: params.node,
			services: params.unusedData.services,
			tagName: 'SMVsc',
		})
		if (sampled?.record.tagName === 'SMVsc') {
			const { delivery, deliveryConf } = readAttributes({ record: sampled.record })
			const multicast = BOOLEAN_TRUE_VALUES.has(
				readAttribute({ record: params.node.record, name: 'multicast' }),
			)
			if (
				delivery !== 'both' &&
				!BOOLEAN_TRUE_VALUES.has(deliveryConf) &&
				(delivery === 'multicast') !== multicast
			)
				return 'not-modifiable'
		}
	}
	return 'modifiable'
}

/** A data set may change only when no control block naming it has its `datSet` setting, by default, `Fix`. */
function dataSetReferenceCapability(params: {
	node: ControlBlockNode
	unusedData: CleanupCapabilities
}): DataCleanupCapability {
	const service = serviceOf({
		node: params.node,
		services: params.unusedData.services,
		tagName: SETTINGS_TAG_BY_CONTROL_BLOCK[params.node.ref.tagName],
	})
	if (!service) return 'not-modifiable'
	return readAttribute({ record: service.record, name: 'datSet' }) === FIXED_SETTING
		? 'fixed'
		: 'modifiable'
}

/**
 * The Services element of a tag ruling a node: its access point's first, else its IED's own (outside any access point).
 * `services` holds every Services element of the tag read, each with its IED and ancestry.
 */
export function serviceOf<GenericService extends ServiceEntry>(params: {
	node: ServiceHolder
	services: readonly GenericService[]
	tagName: string
}): GenericService | undefined {
	const accessPoint = params.node.ancestry.find((record) => record.tagName === 'AccessPoint')
	const sameIed = params.services.filter(
		(service) => service.record.tagName === params.tagName && service.ied.id === params.node.ied.id,
	)
	const atAccessPoint = sameIed.find((service) =>
		service.ancestry.some((record) => record.id === accessPoint?.id),
	)
	return (
		atAccessPoint ??
		sameIed.find(function atIed(service) {
			return !service.ancestry.some((record) => record.tagName === 'AccessPoint')
		})
	)
}
