import { CLIENT_IED_ATTRIBUTE, CONTROL_BLOCK_DATA_SET_ATTRIBUTE } from './dataflow-writes.constants'
import { storedAttribute } from './stored-attribute'

import { NAME_ATTRIBUTE } from '@/v2019C1/constants/attribute-names.constants'

import type { ClientsOfDataSetParams, DataSetClientsView } from './data-set-clients.types'
import type { ReadAttributeParams } from '@/v2019C1/helpers'
import type { AnyRawRecord } from '@dialecte/core'

/**
 * The names of the IEDs receiving a data set, in any of the views given (before and after a transaction, say): the
 * subscribers and clients registered in the control blocks of its logical node naming it, the IEDs whose inputs name
 * those control blocks (by uuid or by names), and its own IED when one of `logControls` logs it. No read: the views
 * come from one read of the IED section.
 */
export function clientsOfDataSet(params: ClientsOfDataSetParams): ReadonlySet<string> {
	const { dataSet, views, logControls } = params
	const name = storedAttribute({ record: dataSet, name: NAME_ATTRIBUTE })
	const clients = new Set<string>()
	for (const view of views) {
		for (const client of clientsInView({ view, dataSet, name, logControls })) clients.add(client)
	}
	return clients
}

/** Whether every client named belongs to the project: a client the document does not hold is another project's. */
export function allClientsOwn(params: {
	clients: ReadonlySet<string>
	ownNames: ReadonlySet<string>
}): boolean {
	const { clients, ownNames } = params
	return [...clients].every((client) => ownNames.has(client))
}

function clientsInView(params: {
	view: DataSetClientsView
	dataSet: AnyRawRecord
	name: string | undefined
	logControls: readonly AnyRawRecord[]
}): string[] {
	const { view, dataSet, name, logControls } = params
	const { iedSection, extRefsByControlBlock } = view
	const namesById = new Map([...iedSection.iedByName].map(([iedName, ied]) => [ied.id, iedName]))
	const holder = iedSection.logicalNodes.find((node) => node.record.id === dataSet.parent?.id)
	const holderName = holder ? namesById.get(holder.ied.id) : undefined
	const clients: string[] = []
	if (
		holderName !== undefined &&
		logControls.some(
			(block) =>
				block.parent?.id === dataSet.parent?.id &&
				storedAttribute({ record: block, name: CONTROL_BLOCK_DATA_SET_ATTRIBUTE }) === name,
		)
	)
		clients.push(holderName)
	for (const block of iedSection.controlBlocks.values()) {
		if (block.ln?.id !== dataSet.parent?.id) continue
		if (storedAttribute({ record: block.record, name: CONTROL_BLOCK_DATA_SET_ATTRIBUTE }) !== name)
			continue
		for (const registration of block.registrations) {
			const registered = registeredIed({ record: registration.record })
			if (registered !== undefined) clients.push(registered)
		}
		for (const extRef of extRefsByControlBlock.get(block.record.id) ?? []) {
			const reader = namesById.get(extRef.ied.id)
			if (reader !== undefined) clients.push(reader)
		}
	}
	return clients
}

/** The IED a registration names: an `IEDName` by its value, a `ClientLN` by its `iedName`. */
export function registeredIed(params: {
	record: ReadAttributeParams['record']
}): string | undefined {
	const { record } = params
	if (record.tagName === 'IEDName') return record.value || undefined
	return storedAttribute({ record, name: CLIENT_IED_ATTRIBUTE })
}
