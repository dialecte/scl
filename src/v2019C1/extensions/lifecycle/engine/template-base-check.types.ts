import type { TemplateBaseComparison } from './diff.types'
import type { RemovalBase } from './removal-base.types'
import type { Config, Scl } from '@/v2019C1/config'
import type {
	SclFileReferenceValues,
	SclFileType,
} from '@/v2019C1/extensions/reference/transaction'
import type * as Core from '@dialecte/core'

export type CheckTemplateBaseParams = {
	/** The report's query or the update's transaction, the IED's references read with it. */
	reader: TemplateBaseReader
	removalBase: RemovalBase
	/** The IED of the project the update starts from. */
	instanceRef: Scl.Ref<'IED'>
	/** The type of file the update reads: the IED's reference of that type is the version it holds. */
	fileType: SclFileType | undefined
}

export type ReadLastReferenceParams = {
	reader: TemplateBaseReader
	instanceRef: Scl.Ref<'IED'>
	fileType: SclFileType
}

export type CheckedTemplateBase = {
	/** The removal base to pair with: unchanged, or `{ kind: 'lineage' }` when the base is set aside. */
	removalBase: RemovalBase
	/** What the report says of the base: absent when none was given. */
	templateBase?: TemplateBaseComparison
}

/** What the check can tell of the base's version against the IED's last reference of that file type. */
export type BaseVersionVerdict =
	| { verdict: 'same' }
	| { verdict: 'refused'; reason: BaseVersionRefusal; missing?: readonly VersionPart[] }

/** Why a base given to an IED update is refused: each is a `REVISION_BASE_OTHER_FILE` `meta.reason`. */
export type BaseVersionRefusal =
	| 'template-base-recorded-version-missing'
	| 'template-base-version-missing'
	| 'template-base-file'
	| 'template-base-version'

/**
 * The part of a file version the check cannot confirm when empty: a Header's `version` (no default). An empty `revision`
 * is the original one (default `""`), so it is compared, never missing.
 */
export type VersionPart = 'version'

export type BaseVersionVerdictParams = {
	/** The IED's last reference of the update's file type, its values read. */
	recorded: SclFileReferenceValues
	/** The base document's values, as `readSourceFileReference` reads them. */
	base: SclFileReferenceValues
}

export type NamesBaseVersionParams = BaseVersionVerdictParams

/** What the check reads the IED's references with: the report's query or the update's transaction. */
export type TemplateBaseReader = Core.Query<Config> | Core.Transaction<Config>
