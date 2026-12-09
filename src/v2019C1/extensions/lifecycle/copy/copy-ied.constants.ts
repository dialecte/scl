import { DEFINITION } from '@/v2019C1/definition'
import { SCL_FILE_TYPE_BY_EXTENSION } from '@/v2019C1/extensions/lifecycle/source-file-type.constants'

import type { Scl } from '@/v2019C1/config'
import type { SclFileType } from '@/v2019C1/extensions/reference/transaction'

/**
 * The values of an IED the project holds only once, the definition declaring no key on them: the element holding the
 * value, its attribute, and why it is unique. A copy renews each on the copy (`renewIdentifiers`).
 */
export const RENEWED_IDENTIFIERS = [
	{
		tagName: 'GSEControl',
		attribute: 'appID',
		rule: 'an appID is unique in the whole system',
	},
	{
		tagName: 'SampledValueControl',
		attribute: 'smvID',
		rule: 'an smvID is unique in the whole system, as an appID',
	},
	{
		tagName: 'LDevice',
		attribute: 'ldName',
		rule: 'an ldName, when set, is unique on its subnetwork and differs from the default names of other logical devices',
		/** The default names (the IED's name and the instance) of the project's logical devices count as taken. */
		defaultNames: true,
	},
] as const satisfies readonly {
	tagName: Scl.ElementsOf
	attribute: string
	rule: string
	defaultNames?: true
}[]

/** The file types of a document an IED copy is refused into: a device file holds exactly one IED, an ISD specifies a system and takes no copy. */
export const COPY_TARGET_REFUSED_FILE_TYPES: ReadonlySet<SclFileType> = new Set([
	'ICD',
	'IID',
	'CID',
	'ISD',
])

/** The file types of a document an IED copy is read from: the project documents. Any other type holds no IED a copy can take, or has them placed with instantiate or fork. */
export const COPY_SOURCE_ACCEPTED_FILE_TYPES: ReadonlySet<SclFileType> = new Set(['SCD', 'SSD'])

/** The file type whose ownership rule a copy follows: the project takes the IED as its own, as for a device file of the project's own making. */
export const COPY_OWNERSHIP_FILE_TYPE: SclFileType = 'IID'

/** The file types a Header declares: the definition's enumeration of its `fileType`. */
const HEADER_FILE_TYPES: readonly string[] =
	DEFINITION.Header.attributes.details.fileType.type.union[0].facets.enumeration

/** Every file type a document can declare: the ones an extension names, and those a Header names (the definition's). */
export const COPY_FILE_TYPES: ReadonlySet<string> = new Set([
	...Object.values(SCL_FILE_TYPE_BY_EXTENSION),
	...COPY_TARGET_REFUSED_FILE_TYPES,
	...HEADER_FILE_TYPES,
])
