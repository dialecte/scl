import type * as Core from '@dialecte/core'

const SCL_NAMESPACE = 'http://www.iec.ch/61850/2003/SCL'

/**
 * A key on the description of a subnetwork's connections, added after the definition's key on their names: no tag of
 * the definition carries a key a tuple reference tells apart and an editable one, so the second is written here.
 */
export const DESCRIPTION_KEY: Core.IdentityConstraint = {
	kind: 'unique',
	name: 'uniqueDescInSubNetwork',
	namespace: SCL_NAMESPACE,
	selector: [{ steps: [{ name: 'ConnectedAP', namespace: SCL_NAMESPACE }] }],
	fields: [[{ steps: [], attribute: { name: 'desc', namespace: '' } }]],
}
