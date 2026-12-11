import { NS_SCL_IMPORT_V1 } from './import-uuids.constants'

import { getAttributeRules } from '@dialecte/core/utils'

import { SCL_DIALECTE_CONFIG } from '@/v2019C1/config/dialecte.config'
import { uuidV5 } from '@/v2019C1/helpers/uuid-v5'

import type { ImportAddresses, ImportUuids } from './import-uuids.types'
import type { AnyAttribute, AnyRawRecord } from '@dialecte/core'

/**
 * The positional address of each record of one file, told at its close: every record of the file must be told, in
 * close order (the SCL import session never sets `recordTagNames`, or the ordinals shift). A record's ordinal is taken the first time it is seen, as an open ancestor or at its own close: all its
 * earlier siblings have closed by then, so its parent's count for its namespace and tag is its ordinal. The counts and
 * addresses of a closed record are dropped: what is held is the open path only.
 */
export function createImportAddresses(): ImportAddresses {
	/** Per open parent id (the root's: ''), the count of children seen per `{namespace uri}|{tag}` */
	const countsByParent = new Map<string, Map<string, number>>()
	/** The address of each open record seen so far */
	const addressById = new Map<string, string>()

	function addressAtClose(params: {
		record: AnyRawRecord
		ancestry: readonly AnyRawRecord[]
	}): string {
		const { record, ancestry } = params
		let parentId = ''
		let parentAddress = ''
		for (const ancestor of ancestry) {
			parentAddress = addressOfSeen({ record: ancestor, parentId, parentAddress })
			parentId = ancestor.id
		}
		const address = addressOfSeen({ record, parentId, parentAddress })
		countsByParent.delete(record.id)
		addressById.delete(record.id)
		return address
	}

	/** The address of a record, its ordinal taken under its parent the first time it is seen. */
	function addressOfSeen(params: {
		record: AnyRawRecord
		parentId: string
		parentAddress: string
	}): string {
		const { record, parentId, parentAddress } = params
		const known = addressById.get(record.id)
		if (known !== undefined) return known
		const key = `${record.namespace.uri}|${record.tagName}`
		const counts = countsByParent.get(parentId) ?? new Map<string, number>()
		const ordinal = counts.get(key) ?? 0
		counts.set(key, ordinal + 1)
		countsByParent.set(parentId, counts)
		const address = `${parentAddress}/${key}[${ordinal}]`
		addressById.set(record.id, address)
		return address
	}

	return { addressAtClose }
}

/**
 * The uuids an import of one file derives: each record handed at its close is told to the file's addresses, and one
 * whose definition carries a `uuid` the file left out (absent or empty in its parsed attributes) gets
 * `uuidV5(NS_SCL_IMPORT_V1, contentHash + "\n" + address)` in place of the one a hook filled. A uuid the file gives is
 * never touched.
 */
export function createImportUuids(params: { contentHash: string }): ImportUuids {
	const { contentHash } = params
	const addresses = createImportAddresses()

	function recordAtClose(closeParams: {
		record: AnyRawRecord
		ancestry: readonly AnyRawRecord[]
		parsedAttributes?: readonly AnyAttribute[]
	}): AnyRawRecord {
		const { record, ancestry, parsedAttributes } = closeParams
		const address = addresses.addressAtClose({ record, ancestry })
		if (!parsedAttributes) return record
		const uuidRules = getAttributeRules({
			dialecteConfig: SCL_DIALECTE_CONFIG,
			record,
			attributeName: 'uuid',
		})
		if (!uuidRules.isDefined) return record
		const namespaceUri = uuidRules.namespace?.uri
		const given = parsedAttributes.find((attribute) => isOwnUuid({ attribute, namespaceUri }))
		if (given?.value) return record
		const uuid = uuidV5({ namespace: NS_SCL_IMPORT_V1, name: `${contentHash}\n${address}` })
		return withUuid({ record, uuid, namespaceUri })
	}

	return { recordAtClose }
}

/**
 * A new record holding `uuid` as its own uuid, the attribute keeping its place. A record without one is returned as it
 * is: on an import `afterStandardizedRecord` has filled every uuid the definition carries before the session sees it.
 */
function withUuid(params: {
	record: AnyRawRecord
	uuid: string
	namespaceUri: string | undefined
}): AnyRawRecord {
	const { record, uuid, namespaceUri } = params
	if (!record.attributes.some((attribute) => isOwnUuid({ attribute, namespaceUri }))) return record
	const attributes = record.attributes.map((attribute) =>
		isOwnUuid({ attribute, namespaceUri }) ? { ...attribute, value: uuid } : attribute,
	)
	return { ...record, attributes }
}

/**
 * Whether an attribute is the element's own `uuid`: no namespace, or the one its definition gives it. A `uuid` of
 * another namespace (a vendor's) is not.
 */
function isOwnUuid(params: { attribute: AnyAttribute; namespaceUri: string | undefined }): boolean {
	const { attribute, namespaceUri } = params
	if (attribute.name !== 'uuid') return false
	const uri = attribute.namespace?.uri
	return !uri || uri === namespaceUri
}
