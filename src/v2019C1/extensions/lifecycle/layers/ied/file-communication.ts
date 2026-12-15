import { readInstanceRedirects } from './instance-redirects'
import { FORKED_FILE_TYPES } from './resolve-ied-instance.constants'

import { toRef } from '@dialecte/core/helpers'

import { readDocumentFileType } from '@/v2019C1/extensions/lifecycle/source-file-type'
import { readAttribute } from '@/v2019C1/helpers'

import type {
	FileCommunicationRedirectsParams,
	FileCommunications,
	PinSubNetworksParams,
	ReadFileCommunicationsParams,
} from './file-communication.types'
import type { Config, Scl } from '@/v2019C1/config'
import type { RedirectMapping } from '@/v2019C1/extensions/reference/transaction/apply-uuid-remap.types'
import type * as Core from '@dialecte/core'
import type { AnyTreeRecord } from '@dialecte/core'

/**
 * The Communication of both versions of the file, when the update keeps the file's identity (a fork on an open ISD or
 * ICD: the Communication section is the file's own, so it follows the other version as a whole) and both hold one, and
 * the subnetworks of the other version the open document holds under another uuid or none, paired by name
 * (`pinnedMatches`: a `SubNetwork` carries a uuid only when an SCD created it, an ICD's has none, and a name is unique
 * in a Communication). `undefined` otherwise: an IED update describes only the connections it adds (a template update, an
 * update of an IED of a project from an IID, or an open ISD without a Communication, which takes the other version's
 * through the placement of the IED's connections).
 */
export async function readFileCommunications(
	reader: Core.Query<Config> | Core.Transaction<Config>,
	params: ReadFileCommunicationsParams,
): Promise<FileCommunications | undefined> {
	if (params.policy.placementIdentity !== 'keep') return undefined
	// one counted read: a fork updating an IED of a project (from an IID) describes only the connections it adds
	const openFileType = await readDocumentFileType(reader)
	if (!openFileType || !FORKED_FILE_TYPES.has(openFileType)) return undefined
	const [sourceRoot, targetRoot] = await Promise.all([
		params.sourceQuery.getRoot(),
		reader.getRecord(params.anchor),
	])
	const source = sourceRoot?.children.find((child) => child.tagName === 'Communication')
	const target = targetRoot?.children.find((child) => child.tagName === 'Communication')
	if (!source || !target) return undefined
	const sourceRef = toRef(source) as Scl.Ref<'Communication'>
	const targetRef = toRef(target) as Scl.Ref<'Communication'>
	return {
		source: sourceRef,
		target: targetRef,
		pinnedMatches: await pinSubNetworks(reader, {
			sourceQuery: params.sourceQuery,
			source: sourceRef,
			target: targetRef,
		}),
	}
}

/** The subnetworks of the other version pinned onto the open document's of the same name, by record id. One read of each tree. */
async function pinSubNetworks(
	reader: Core.Query<Config> | Core.Transaction<Config>,
	params: PinSubNetworksParams,
): Promise<ReadonlyMap<string, string>> {
	const [sourceTree, targetTree] = await Promise.all([
		params.sourceQuery.any.getTree(params.source),
		reader.any.getTree(params.target),
	])
	const targetNets = (targetTree?.tree ?? []).filter(isSubNetwork)
	const targetUuids = new Set(
		targetNets.map((net) => uuidOf(net)).filter((uuid) => uuid !== undefined),
	)
	const pairs = (sourceTree?.tree ?? [])
		.filter(isSubNetwork)
		.filter((net) => !targetUuids.has(uuidOf(net) ?? ''))
		.flatMap(function pinOntoSameName(net) {
			const same = targetNets.find((candidate) => nameOf(candidate) === nameOf(net))
			return same ? [[net.id, same.id] as const] : []
		})
	return new Map(pairs)
}

function isSubNetwork(record: AnyTreeRecord): boolean {
	return record.tagName === 'SubNetwork'
}

function nameOf(record: AnyTreeRecord): string | undefined {
	return readAttribute({ record, name: 'name', defaults: 'none' }) || undefined
}

function uuidOf(record: AnyTreeRecord): string | undefined {
	return readAttribute({ record, name: 'uuid', defaults: 'none' }) || undefined
}

/**
 * Where a connection of the other version's Communication lands: it names the other version's IED and access points by
 * uuid, which stand for the open document's IED and the elements the IED walk paired (by uuid, else by key), so the
 * Communication walk pairs a connection of the other version with the open one instead of adding a second. One read of
 * the IED's tree and of the source IED's uuid.
 */
export async function readFileCommunicationRedirects(
	reader: Core.Query<Config> | Core.Transaction<Config>,
	params: FileCommunicationRedirectsParams,
): Promise<RedirectMapping[]> {
	const { uuid } = await params.sourceQuery.getAttributes(params.iedRef)
	const own: RedirectMapping[] = uuid
		? [{ sourceUuid: uuid, target: toRef(params.instance) as Scl.Ref<'IED'> }]
		: []
	const paired = await readInstanceRedirects(reader, {
		instance: params.instance,
		matchKey: params.matchKey,
		keyPairings: params.keyPairings,
	})
	return [...own, ...paired]
}
