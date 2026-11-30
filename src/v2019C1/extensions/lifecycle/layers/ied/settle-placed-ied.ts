import { isIsdInstance } from './is-isd-instance'
import { bindConnections, nameConnections } from './name-connections'
import { fillOriginalEdition } from './original-edition'

import { REAL_DEVICE_FILE_TYPES } from '@/v2019C1/extensions/lifecycle/ied/classify-ieds.constants'
import { writeProvenance } from '@/v2019C1/extensions/reference/transaction'

import type { SettlePlacedIedParams } from './settle-placed-ied.types'
import type { Config } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'

/**
 * An IED placed under its final name (claimed before the clone), its identity final: its connections bound to its access
 * points and naming it, the edition of a device file kept, the file it came from recorded. The settle step of every IED placement, one IED placed alone or several a template carries.
 */
export async function settlePlacedIed(
	tx: Core.Transaction<Config>,
	params: SettlePlacedIedParams,
): Promise<void> {
	const { sourceQuery, fileType, policy, placed, connections, sourceName } = params
	// a connection the source names by names only is given its access point's uuid: it then belongs to the IED placed,
	// never to another IED of its name
	await bindConnections(tx, { ied: placed, cloneMappings: connections })
	// a connection names the IED by its name: one naming it by names only cannot follow it, it is written here
	await nameConnections(tx, { ied: placed, cloneMappings: connections })
	// a device file's IED keeps the edition it was generated in
	await fillOriginalEdition(tx, { sourceQuery, placed, fileType })
	// an ISD instance, placed as a fork, records the ISD too: it is how its IED came into the project
	const isdInstance = isIsdInstance({ fileType, iedName: sourceName })
	// a device file (an ICD, an IID) is recorded whatever the identity placed with: it tells a real device
	if (policy.writesProvenance || isdInstance || REAL_DEVICE_FILE_TYPES.has(fileType)) {
		await writeProvenance(tx, { sourceQuery, target: { anchor: 'ied', root: placed, fileType } })
	}
}
