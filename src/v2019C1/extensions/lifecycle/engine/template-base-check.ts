import { throwDialecteError } from '@dialecte/core'

import { SCL_ERRORS } from '@/v2019C1/errors'
import { readSourceFileReference } from '@/v2019C1/extensions/reference/transaction/write-provenance'
import { readAttributes } from '@/v2019C1/helpers'

import type {
	BaseVersionVerdict,
	BaseVersionVerdictParams,
	CheckedTemplateBase,
	CheckTemplateBaseParams,
	NamesBaseVersionParams,
	ReadLastReferenceParams,
} from './template-base-check.types'
import type { SclFileReferenceValues } from '@/v2019C1/extensions/reference/transaction'

/**
 * The base given to an IED update, checked once per report or apply against the IED's last reference of the update's
 * file type: another version is refused (`REVISION_BASE_OTHER_FILE`) before anything is written. Any removal base but a
 * template base, and an IED recording no reference of that type, pass unchanged.
 */
export async function checkTemplateBase(
	params: CheckTemplateBaseParams,
): Promise<CheckedTemplateBase> {
	const { reader, removalBase, instanceRef, fileType } = params
	if (removalBase.kind !== 'template-base' || fileType === undefined) return { removalBase }

	const base = await readSourceFileReference({ sourceQuery: removalBase.query, fileType })
	const recorded = await readLastReference({ reader, instanceRef, fileType })
	if (!recorded) {
		// nothing proves the base: the update runs on the lineage, and the report says so
		return {
			removalBase: { kind: 'lineage' },
			templateBase: {
				status: 'set-aside',
				reason: 'no-device-file-reference',
				base: base.attributes,
			},
		}
	}

	const verdict = baseVersionVerdict({ recorded, base: base.attributes })
	if (verdict.verdict === 'same') {
		return {
			removalBase,
			templateBase: { status: 'compared', base: base.attributes, recorded },
		}
	}
	throwDialecteError(SCL_ERRORS.REVISION_BASE_OTHER_FILE, {
		meta: {
			reason: verdict.reason,
			recorded,
			base: base.attributes,
			...(verdict.missing && { missing: verdict.missing }),
		},
		detail: `the version given as the base (${describe(base.attributes)}) is not the one the IED last records (${describe(recorded)})`,
	})
}

/** The values of the IED's last `SclFileReference` of a file type (the list is the history of imports, latest last). */
async function readLastReference(
	params: ReadLastReferenceParams,
): Promise<SclFileReferenceValues | undefined> {
	const { reader, instanceRef, fileType } = params
	const lists = await reader.getChildren(instanceRef, 'IEDSourceFiles')
	const references = (
		await Promise.all(lists.map((list) => reader.getChildren(list, 'SclFileReference')))
	).flat()
	const readValues = references.map((reference) =>
		readAttributes({ record: reference, defaults: 'none' }),
	)
	const attributes = readValues.filter((values) => values.fileType === fileType).at(-1)
	if (!attributes) return undefined
	return {
		fileType,
		version: attributes.version ?? '',
		revision: attributes.revision ?? '',
		fileName: attributes.fileName ?? '',
		fileUuid: attributes.fileUuid ?? '',
	}
}

/**
 * What can be told of the base's version against the IED's last reference of that file type: another file, a version
 * either side does not state, another version, or the same.
 *
 * @intent Tell why a base given to an IED update is refused or that it is the version the IED last records
 */
export function baseVersionVerdict(params: BaseVersionVerdictParams): BaseVersionVerdict {
	const { recorded, base } = params
	// another file is the more basic answer: compared only when both name a uuid
	if (recorded.fileUuid && base.fileUuid && recorded.fileUuid !== base.fileUuid) {
		return { verdict: 'refused', reason: 'template-base-file' }
	}
	// the IED's record decides what can be confirmed; a base cannot make up for it
	if (!recorded.version) {
		return {
			verdict: 'refused',
			reason: 'template-base-recorded-version-missing',
			missing: ['version'],
		}
	}
	if (!base.version) {
		return { verdict: 'refused', reason: 'template-base-version-missing', missing: ['version'] }
	}
	const differs =
		recorded.fileType !== base.fileType ||
		recorded.version !== base.version ||
		recorded.revision !== base.revision
	return differs ? { verdict: 'refused', reason: 'template-base-version' } : { verdict: 'same' }
}

/**
 * Whether the base given to an IED update is the version of its device file the IED last records: the base is the
 * file the user picks now, under any name, so the name never decides; the file uuid decides when both hold one, then
 * the type, version and revision. A guard
 * against a wrong pick, not a proof. Not the writer's dedupe: see `namesSameVersion`.
 *
 * @intent Tell whether a base given to an IED update is the version the IED last records
 */
export function namesBaseVersion(params: NamesBaseVersionParams): boolean {
	return baseVersionVerdict(params).verdict === 'same'
}

function describe(values: SclFileReferenceValues): string {
	const named = `${values.fileName || 'no file name'} ${values.version} ${values.revision}`.trim()
	return values.fileUuid ? `${named}, file uuid ${values.fileUuid}` : named
}
