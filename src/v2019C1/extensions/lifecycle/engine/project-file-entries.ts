import { readAttribute } from '@/v2019C1/helpers'

import type { ProjectFileUuid } from './project-file-entries.types'
import type { Config } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'
import type { AnyTrackedRecord, AnyTreeRecord } from '@dialecte/core'

/*
 * An IED's `MinRequestedSCDFile` entry for the project's own file is the project's: an update walk never lists, adds,
 * changes nor removes it. These read the trees the walk already holds, never the store, unlike the stamping of the
 * entries, which writes them; only the project's `Header` is read, once.
 */

/** The reader of the project's own file uuid: its `Header` read on the first call only. */
export function projectFileUuidReader(query: Core.Query<Config>): ProjectFileUuid {
	let read: Promise<string | undefined> | undefined
	return function projectFileUuid() {
		read ??= readHeaderUuid(query)
		return read
	}
}

async function readHeaderUuid(query: Core.Query<Config>): Promise<string | undefined> {
	const [header] = await query.getRecordsByTagName('Header')
	const uuid = header
		? readAttribute({ record: header, name: 'uuid', defaults: 'none' })?.trim()
		: ''
	return uuid || undefined
}

/** Whether the node is an IED's entry for the file of that uuid (the project's own file). Pure. */
export function isProjectFileEntry(params: {
	node: AnyTrackedRecord
	fileUuid: string | undefined
}): boolean {
	const { node, fileUuid } = params
	if (!fileUuid || node.tagName !== 'MinRequestedSCDFile') return false
	return readAttribute({ record: node, name: 'fileUuid', defaults: 'none' })?.trim() === fileUuid
}

/**
 * Whether the node holds the IED's entries for files only the project's own: at least one entry, each the project's.
 * An empty holder is not one. Pure.
 */
export function isProjectFileWrapper(params: {
	node: AnyTreeRecord
	fileUuid: string | undefined
}): boolean {
	const { node, fileUuid } = params
	if (!fileUuid || node.tagName !== 'MinRequestedSCDFiles' || node.tree.length === 0) return false
	return node.tree.every((child) => isProjectFileEntry({ node: child, fileUuid }))
}

/** Whether the node is the project's own entry, the uuid read only for an entry. */
export async function isOwnEntry(params: {
	node: AnyTreeRecord
	projectFileUuid: ProjectFileUuid | undefined
}): Promise<boolean> {
	const { node, projectFileUuid } = params
	if (!projectFileUuid || node.tagName !== 'MinRequestedSCDFile') return false
	const fileUuid = await projectFileUuid()
	return isProjectFileEntry({ node, fileUuid })
}

/** Whether the node holds only the project's own entries, the uuid read only for such a holder. */
export async function isOwnWrapper(params: {
	node: AnyTreeRecord
	projectFileUuid: ProjectFileUuid | undefined
}): Promise<boolean> {
	const { node, projectFileUuid } = params
	if (!projectFileUuid || node.tagName !== 'MinRequestedSCDFiles') return false
	const fileUuid = await projectFileUuid()
	return isProjectFileWrapper({ node, fileUuid })
}

/**
 * The record ids of the project's own entries an added element holds: a holder of entries (the only element they sit
 * in) adds the others without them. The uuid is read only for a holder of entries.
 */
export async function ownEntriesIn(params: {
	node: AnyTreeRecord
	projectFileUuid: ProjectFileUuid | undefined
}): Promise<string[]> {
	const { node, projectFileUuid } = params
	if (!projectFileUuid || node.tagName !== 'MinRequestedSCDFiles') return []
	const fileUuid = await projectFileUuid()
	return node.tree
		.filter((entry) => isProjectFileEntry({ node: entry, fileUuid }))
		.map(({ id }) => id)
}
