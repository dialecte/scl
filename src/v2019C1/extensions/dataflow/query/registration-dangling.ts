import { REGISTRATION_ACCESS_POINT_ATTRIBUTE } from '../constants/registration.constants'
import { findDanglingLinks } from './find-dangling-links'

import { readAttributes } from '@/v2019C1/helpers'

import type { DanglingLink, Registration } from '../dataflow.types'
import type { DataflowContext } from './dataflow-context.types'
import type { ControlBlockNode, IedNode } from './ied-section.types'
import type { Scl } from '@/v2019C1/config'

/**
 * The `apRef` of the registration of a subscriber that names no access point of the subscriber's IED, listed and never
 * repaired. A registration the document does not resolve has no subscriber to judge it against: nothing is listed.
 */
export async function registrationDangling(params: {
	registration: Registration | undefined
	controlBlock: ControlBlockNode | undefined
	subscriber: Scl.Ref<'IED'>
	context: DataflowContext
}): Promise<DanglingLink[]> {
	const { registration, controlBlock, subscriber, context } = params
	const node = controlBlock?.registrations.find(
		(candidate: IedNode<'IEDName' | 'ClientLN'>) => candidate.ref.id === registration?.element.id,
	)
	if (!registration || !node) return []
	const { accessPointNamesByIed } = await context.iedSection()
	const accessPointNames = accessPointNamesByIed.get(subscriber.id) ?? new Set<string>()
	const attributes = readAttributes({ record: node.record, defaults: 'none' })
	return findDanglingLinks({
		element: registration.element,
		attributes,
		links: [
			{
				attribute: REGISTRATION_ACCESS_POINT_ATTRIBUTE,
				found: accessPointNames.has(attributes[REGISTRATION_ACCESS_POINT_ATTRIBUTE] ?? ''),
			},
		],
	})
}
