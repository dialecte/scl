import {
	DATA_SET_SERVICE_TAG,
	FIXED_SETTING,
	SETTINGS_TAG_BY_CONTROL_BLOCK,
} from '../constants/data-cleanup.constants'
import { isFixed } from './plan-subscription-bookkeeping'
import {
	BOOLEAN_TRUE_VALUES,
	DATAFLOW_ENGINEERING_RIGHT,
	ENGINEERING_RIGHT_ATTRIBUTE,
	OWNER_ATTRIBUTE,
} from './plan-subscription-bookkeeping.constants'

import { CONF_REV_CONTROL_TAGS } from '@/v2019C1/extensions/lifecycle/layers/ied/bump-data-set-conf-revs.constants'
import { readAttribute, readAttributes } from '@/v2019C1/helpers'

import type {
	CleanupServiceTag,
	DataCleanupCapability,
	DataCleanupCapabilityParams,
} from './data-cleanup-capability.types'
import type { ControlBlockNode, IedNode } from './ied-section.types'
import type { UnusedDataSection } from './unused-data-section.types'
import type { AnyRawRecord } from '@dialecte/core'

type CleanupCapabilities = DataCleanupCapabilityParams['unusedData']

/** Whether an IED's capabilities and engineering right allow cleanup of a data set entry, data set or control block. */
export function dataCleanupCapability(params: DataCleanupCapabilityParams): DataCleanupCapability {
	const { node, unusedData } = params
	if (isFixed({ ancestry: node.ancestry })) return 'engright'
	if (isReceivedForDataflow({ ancestry: node.ancestry, projectId: unusedData.projectId }))
		return 'engright'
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

/** Whether the IED was received from another project with the right to add data flow to it: nothing of it is removed. */
function isReceivedForDataflow(params: {
	ancestry: readonly AnyRawRecord[]
	projectId: string | undefined
}): boolean {
	const ied = params.ancestry.find((record) => record.tagName === 'IED')
	if (!ied) return false
	if (
		readAttribute({ record: ied, name: ENGINEERING_RIGHT_ATTRIBUTE }) !== DATAFLOW_ENGINEERING_RIGHT
	)
		return false
	const owner = readAttribute({ record: ied, name: OWNER_ATTRIBUTE, defaults: 'none' })
	return owner !== '' && owner !== params.projectId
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
	if (!service) return 'modifiable'
	const modify = readAttribute({ record: service.record, name: 'modify' })
	if (!BOOLEAN_TRUE_VALUES.has(modify)) return 'not-modifiable'
	const maxAttributes = readAttribute({
		record: service.record,
		name: 'maxAttributes',
		defaults: 'none',
	})
	const dataSet =
		params.node.ref.tagName === 'DataSet' ? params.node.record : params.node.ancestry.at(-1)
	const entries = dataSet?.children.filter((child) => child.tagName === 'FCDA').length ?? 0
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
	return Object.values(readAttributes({ record: service.record })).includes(FIXED_SETTING)
		? 'fixed'
		: 'modifiable'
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

function serviceOf(params: {
	node: IedNode
	services: UnusedDataSection['services']
	tagName: CleanupServiceTag
}): UnusedDataSection['services'][number] | undefined {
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
