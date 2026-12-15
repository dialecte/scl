import type { IcdFork, ImportIcdParams, OpenIcdForkParams } from './icd-fork.test-helpers.types'
import type { Config, Scl } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'

/**
 * An ICD opened in the project, and another version of it as a file to fork from, each imported under the extension
 * `.icd`, with the refs a fork onto the open ICD is asked with.
 */
export async function openIcdFork(params: OpenIcdForkParams): Promise<IcdFork> {
	const { project, openXml, otherXml } = params
	const open = await importIcd({ project, xml: openXml, fileName: 'P1.icd' })
	const other = await importIcd({ project, xml: otherXml, fileName: 'P1-other.icd' })
	return {
		open,
		sourceQuery: other.query,
		ref: await onlyIedOf(other.query),
		targetInstance: await onlyIedOf(open.query),
		anchor: await rootOf(open.query),
	}
}

/** `xml` imported into `project` under `fileName` (its extension sets the open file type) and opened. */
export async function importIcd(params: ImportIcdParams) {
	const { project, xml, fileName } = params
	const { documentId } = await project.importFile(new File([xml], fileName, { type: 'text/xml' }))
	return project.openDocument(documentId)
}

async function onlyIedOf(query: Core.Query<Config>): Promise<Scl.Ref<'IED'>> {
	const [ied] = await query.getRecordsByTagName('IED')
	if (!ied) throw new Error('the ICD holds no IED')
	return { tagName: 'IED', id: ied.id }
}

async function rootOf(query: Core.Query<Config>): Promise<Scl.Ref<'SCL'>> {
	const root = await query.getRoot()
	return { tagName: 'SCL', id: root.id }
}
