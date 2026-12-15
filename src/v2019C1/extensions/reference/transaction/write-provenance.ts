import { holdsOwnFileIdentity, readSclEdition } from './source-file-edition'
import { ROOT_ANCHORS } from './write-provenance.constants'

import { throwDialecteError } from '@dialecte/core'

import { SCL_ERRORS } from '@/v2019C1/errors'
import { isSingletonChild } from '@/v2019C1/extensions/identity/query/singleton-child'
import { findOwnProvenance } from '@/v2019C1/extensions/reference/query/provenance/find-own-provenance'
import { readAttribute } from '@/v2019C1/helpers'

import type {
	ProvenanceTarget,
	ReadSourceFileReferenceParams,
	SclFileReferenceSource,
	SclFileType,
	WriteProvenanceParams,
	WriteProvenanceResult,
} from './write-provenance.types'
import type { Config } from '@/v2019C1/config'
import type * as Core from '@dialecte/core'
import type { AnyRawRecord, AnyTrackedRecord, AnyTreeRecord } from '@dialecte/core'

/**
 * Records the source file an element or the document was made from: an `SclFileReference` sourced from the source
 * `Header` (`version` / `revision` / `fileUuid`) and store (`fileName`, the document's name with its extension). The
 * same writer serves a placement and an update; function/application references name the latest source version, while
 * IED/document references retain history.
 *
 * The anchor is chosen by `target`:
 * - `function` / `application` — the root's own `FunctionSclRef` / `ApplicationSclRef` naming the source file (the
 *   same `fileUuid`, or the same `fileName`, with or without the extension, when the source names no uuid) is
 *   rewritten to the source's version and revision — the root records one reference per file; with none, one is
 *   added. A function's references of other files (the file its template was made from) are left; an application
 *   holds one reference, the latest source file's, so its reference of another file is replaced by the source's.
 * - `document` — appended to the target `Header > SourceFiles` (SSD / SCD), unless the Header already lists that file
 *   version: the files newly imported are appended, in the order they were.
 * - `ied` — appended to the selected IED's `IEDSourceFiles`, unless that file type, identity, version and revision
 *   are already listed. Older versions and other files are retained in order; the target Header is left unchanged.
 *
 * `fileUuid` is the source Header's uuid when the file holds one of its own (an edition from 2007 C 5 on; a root stating
 * no version is a 2003 file), else empty:
 * an import gives the Header of an earlier file a uuid that names no file; such a reference is matched by its file name, so
 * two earlier files of one name, version and revision read as one. `version` / `revision` fall back to empty
 * strings when the (optional) Header attributes are absent. Returns whether
 * it changed what is recorded (`changed`): an element that records that file version already, as its only reference
 * to that file, is left as it is. A document already listing that file version is also left unchanged; an IED listing it
 * before a later version moves its reference to the end (the history of imports, latest last), children kept.
 *
 * @intent record which template file an instance came from, add an SclFileReference to a Function/Application/IED/Header, write source file provenance
 */
export async function writeProvenance(
	tx: Core.Transaction<Config>,
	params: WriteProvenanceParams,
): Promise<WriteProvenanceResult> {
	const { sourceQuery, target } = params

	const sourceFile = await readSourceFileReference({
		sourceQuery,
		fileType: fileTypeOf(target),
	})
	const { attributes } = sourceFile

	if (target.anchor === 'ied') {
		const sourceFiles = await tx.ensureChild(target.root, { tagName: 'IEDSourceFiles' })
		const listed = await tx.getChildren(sourceFiles, 'SclFileReference')
		const recorded = listed.find((reference) => namesSameVersion({ reference, sourceFile }))
		if (!recorded) {
			await tx.addChild(sourceFiles, { tagName: 'SclFileReference', attributes })
			return { changed: true }
		}
		// the list is the history of imports, latest last: a version imported again goes to the end, kept with its children
		if (listed.at(-1)?.id === recorded.id) return { changed: false }
		await tx.any.move(recorded, { parent: sourceFiles })
		return { changed: true }
	}

	if (target.anchor === 'document') {
		const header = await tx.getRecord({ tagName: 'Header' })
		if (!header) {
			throwDialecteError(SCL_ERRORS.TARGET_HEADER_MISSING, {
				detail: 'writeProvenance: document anchor requires a target Header',
			})
		}
		const sourceFiles = await tx.ensureChild(header, { tagName: 'SourceFiles' })
		const listed = await tx.getChildren(sourceFiles, 'SclFileReference')
		if (listed.some((reference) => namesSameVersion({ reference, sourceFile }))) {
			return { changed: false }
		}
		await tx.addChild(sourceFiles, { tagName: 'SclFileReference', attributes })
		return { changed: true }
	}

	const { tag } = ROOT_ANCHORS[target.anchor]
	const own = await findOwnProvenance(tx, { element: target.root })
	const [recorded, ...duplicates] = own.filter(
		({ wrapper, reference }) => wrapper.tagName === tag && namesSameFile({ reference, sourceFile }),
	)
	if (!recorded) {
		// a root that admits one wrapper (an application's `ApplicationSclRef`) records one file, the latest source:
		// the wrapper it holds (made when none) keeps no reference of another file
		if (isSingletonChild({ parentTag: target.root.tagName, childTag: tag })) {
			const wrapper = await tx.any.ensureChild(target.root, { tagName: tag, attributes: {} })
			for (const reference of await tx.any.getChildren(wrapper, 'SclFileReference')) {
				await tx.any.delete(reference)
			}
			await tx.any.addChild(wrapper, { tagName: 'SclFileReference', attributes })
			return { changed: true }
		}
		const sclRef = await tx.addChild(target.root, { tagName: tag })
		await tx.addChild(sclRef, { tagName: 'SclFileReference', attributes })
		return { changed: true }
	}
	const rewritten = !namesSameVersion({ reference: recorded.reference, sourceFile })
	if (rewritten) {
		// a source the store gives no name keeps the name the reference holds
		const fileName =
			attributes.fileName || heldValue({ reference: recorded.reference, name: 'fileName' }) || ''
		await tx.any.update(recorded.reference, { attributes: { ...attributes, fileName } })
	}
	for (const { wrapper } of duplicates) await tx.any.delete(wrapper)
	return { changed: rewritten || duplicates.length > 0 }
}

/**
 * Source the shared `SclFileReference` payload from the source document (single source of truth). The file name
 * carries the document's extension; a document with no name gives no file name.
 */
export async function readSourceFileReference(
	params: ReadSourceFileReferenceParams,
): Promise<SclFileReferenceSource> {
	const { sourceQuery, fileType } = params
	const [header] = await sourceQuery.getRecordsByTagName('Header')
	const headerAttributes = header ? await sourceQuery.getAttributes(header) : undefined
	// a file of an edition before the Header uuid holds none of its own: the one its import gave it names nothing
	const sourceRoot = await sourceQuery.getRoot()
	const ownIdentity = holdsOwnFileIdentity(readSclEdition(sourceRoot))

	const { name, extension } = await sourceQuery.getDocumentInfo()

	return {
		attributes: {
			fileType,
			version: headerAttributes?.version ?? '',
			revision: headerAttributes?.revision ?? '',
			fileName: name ? `${name}${extension}` : '',
			fileUuid: (ownIdentity && headerAttributes?.uuid) || '',
		},
		nameWithoutExtension: name,
	}
}

/**
 * Whether a reference names the source file: by its uuid, or, when the source names no uuid, by its name with or
 * without the extension (a reference recorded earlier may hold the name alone).
 */
function namesSameFile(params: {
	reference: AnyRawRecord | AnyTrackedRecord | AnyTreeRecord
	sourceFile: SclFileReferenceSource
}): boolean {
	const { reference, sourceFile } = params
	const { attributes, nameWithoutExtension } = sourceFile
	if (heldValue({ reference, name: 'fileType' }) !== attributes.fileType) return false
	if (attributes.fileUuid) return heldValue({ reference, name: 'fileUuid' }) === attributes.fileUuid
	if (heldValue({ reference, name: 'fileUuid' })) return false
	const heldName = heldValue({ reference, name: 'fileName' })
	return heldName === attributes.fileName || heldName === nameWithoutExtension
}

/**
 * Whether a reference names the same version of the same file as the source: the same file (see
 * {@link namesSameFile}), the same `version` and `revision`. The name a store gives the file is not part of it.
 */
function namesSameVersion(params: {
	reference: AnyRawRecord | AnyTrackedRecord | AnyTreeRecord
	sourceFile: SclFileReferenceSource
}): boolean {
	const { reference, sourceFile } = params
	const { attributes } = sourceFile
	return (
		namesSameFile({ reference, sourceFile }) &&
		(heldValue({ reference, name: 'version' }) ?? '') === attributes.version &&
		(heldValue({ reference, name: 'revision' }) ?? '') === attributes.revision
	)
}

/** The value a reference holds, absent → `undefined`. */
function heldValue(params: {
	reference: AnyRawRecord | AnyTrackedRecord | AnyTreeRecord
	name: string
}): string | undefined {
	const { reference, name } = params
	return readAttribute({ record: reference, name, defaults: 'none', fullObject: true })?.value
}

function fileTypeOf(target: ProvenanceTarget): SclFileType {
	return target.anchor === 'document' || target.anchor === 'ied'
		? target.fileType
		: ROOT_ANCHORS[target.anchor].fileType
}
