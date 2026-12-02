import { PARTIAL_ENGINEERING_RIGHTS, REAL_IED_FILE_TYPES } from './export-options.constants'
import { readProjectHeaderId } from './read-project-header-id'

import { classifyIeds } from '@/v2019C1/extensions/lifecycle/ied/classify-ieds'
import { isNativeRecord } from '@/v2019C1/extensions/reference/query/find/is-native-record'
import { readAttributes } from '@/v2019C1/helpers'

import type {
	IedExportFileType,
	IedExportRefusal,
	PartialEngineeringRight,
} from './export-options.types'
import type { Config, Scl } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'

/**
 * Why `extract.ied` refuses each file type for an IED, `undefined` when it writes it: an ISD is written for a specification
 * IED only; a CID, an IID or an ICD for a real IED the project holds whole, not one with the `fix` or `dataflow` right whose
 * `owner` is absent or not the project's Header id, which the project may hold only in part; a CID only for one
 * with a network address (one of its connections holds an `Address`), an IID whatever its addresses. One rule for the
 * export and for the options a tool reads.
 */
export async function readIedExportRefusals(
	query: Core.Query<Config>,
	params: {
		iedRef: Scl.Ref<'IED'>
		iedName: string
		/** The file types asked for: the holding is read only when a CID or an IID is, the network address only when a CID is. */
		fileTypes: readonly IedExportFileType[]
		/** The document whose Header id names the project: `query`'s document by default. */
		projectQuery?: Core.Query<Config>
	},
): Promise<Partial<Record<IedExportFileType, IedExportRefusal>>> {
	const { iedRef, iedName, fileTypes, projectQuery = query } = params
	const meta = { ied: { tagName: 'IED' as const, id: iedRef.id } }
	const classifications = await classifyIeds(query)
	const implemented = classifications.some(function isSelectedImplemented(classification) {
		return classification.ied.id === iedRef.id && classification.kind === 'implemented'
	})
	if (!implemented) {
		const notImplemented: IedExportRefusal = { key: 'IED_NOT_IMPLEMENTED', meta }
		return { CID: notImplemented, IID: notImplemented, ICD: notImplemented }
	}
	const notSpecification: IedExportRefusal = { key: 'IED_NOT_SPECIFICATION', meta }
	const partial = fileTypes.some((fileType) => REAL_IED_FILE_TYPES.includes(fileType))
		? await readPartialHolding(query, { iedRef, projectQuery })
		: undefined
	if (partial) return { ISD: notSpecification, CID: partial, IID: partial, ICD: partial }
	const connected = fileTypes.includes('CID')
		? await holdsAnAddress(query, { iedRef, iedName })
		: true
	return {
		ISD: notSpecification,
		...(connected ? {} : { CID: { key: 'IED_NOT_CONNECTED', meta } }),
	}
}

/**
 * The refusal of an IED the project may hold only in part: one with the `fix` or `dataflow` right whose `owner` is absent
 * or not the project's Header id (another project's IED received in part, or one whose project cannot be told).
 * `undefined` for an IED whose owner is the project, the project's own IED frozen while its data flow is engineered
 * elsewhere, and for an IED held with the full right. The project's Header id is read only when an owner is compared.
 */
async function readPartialHolding(
	query: Core.Query<Config>,
	params: { iedRef: Scl.Ref<'IED'>; projectQuery: Core.Query<Config> },
): Promise<IedExportRefusal | undefined> {
	const { iedRef, projectQuery } = params
	const ied = await query.getRecord(iedRef)
	if (!ied) return undefined
	const { engRight, owner } = readAttributes({ record: ied, defaults: 'none' })
	if (!isPartialEngineeringRight(engRight)) return undefined
	const iedMeta = { tagName: 'IED' as const, id: iedRef.id }
	if (!owner) return { key: 'IED_PARTIAL', meta: { ied: iedMeta, engRight } }
	const project = await readProjectHeaderId(projectQuery, {
		detail: `the project names itself in no Header id, the owner ${owner} of an IED with the ${engRight} right cannot be compared with it`,
	})
	if (owner === project) return undefined
	return { key: 'IED_PARTIAL', meta: { ied: iedMeta, engRight, owner, project } }
}

/** Whether an engineering right is one under which the project may hold an IED only in part. */
function isPartialEngineeringRight(
	engRight: string | undefined,
): engRight is PartialEngineeringRight {
	return PARTIAL_ENGINEERING_RIGHTS.some(function isRight(right) {
		return right === engRight
	})
}

/** Whether one of the IED's connections (its name and one of its access points) holds an `Address`. */
async function holdsAnAddress(
	query: Core.Query<Config>,
	params: { iedRef: Scl.Ref<'IED'>; iedName: string },
): Promise<boolean> {
	const { iedRef, iedName } = params
	const accessPoints = await query.getChildren(iedRef, 'AccessPoint')
	const apNames = new Set(accessPoints.map((record) => readAttributes({ record }).name))
	const connections = await query.getRecordsByTagName('ConnectedAP')
	return connections.some(function isAddressedConnectionOfIed(connection) {
		if (!isNativeRecord(connection)) return false
		const { iedName: connectedIed, apName } = readAttributes({ record: connection })
		return (
			connectedIed === iedName &&
			apNames.has(apName) &&
			connection.children.some((child) => child.tagName === 'Address')
		)
	})
}
